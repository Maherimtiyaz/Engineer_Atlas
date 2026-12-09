---
id: lesson.mle.transfer-learning-fine-tuning
title: Transfer learning and fine-tuning in PyTorch
type: text
track: ai-ml
topics: [Deep learning, PyTorch, Neural networks]
est_min: 65
objectives:
  - Pre-train a small convolutional backbone on a source task, save only its weights, and load them into a model with a new head.
  - Freeze a backbone correctly, including BatchNorm statistics, and train only a new head (a linear probe).
  - Fine-tune the whole network with separate learning rates per parameter group and a warm-up plus cosine schedule.
  - Compare transfer against a from-scratch baseline over several data splits, and recognise negative transfer and destroyed features.
prerequisites: [lesson.mle.training-practice-early-stopping, lesson.mle.pytorch-training-loop]
real_world: >
  Almost no production vision, audio or language model is trained from random weights. Teams start from a
  backbone pretrained on a large dataset and adapt it to their task with a few hundred or thousand labels -
  defect photos from one factory, scans from one hospital, tickets from one product. The same recipe applies
  whether the backbone is a ResNet, a speech encoder or a Transformer: replace the head, decide what to freeze,
  and fine-tune gently enough to keep what the backbone already knows.
visual: |
  SOURCE task (10 digits, ~900 labels)          TARGET task ("is it prime?", 20 labels)
  [ conv ─ BN ─ conv ─ BN ─ pool ─ dense ] ─► head(10)      head(10) thrown away
                      │ backbone.pt                       ▼
                      └──────────────► [ same backbone ] ─► NEW head(2)

  options on the target:
    frozen       backbone fixed (requires_grad=False AND eval mode) ── head lr 1e-2
    fine-tune    backbone lr 3e-4  ·  head lr 1e-2  ·  warm-up then cosine decay
    one high LR  everything lr 1e-2  ──► pretrained features get overwritten
visual_alt: >
  A backbone of two convolution blocks and a dense layer is trained with a ten-class head on the source task.
  Its weights are saved, the old head is thrown away, and the same backbone gets a new two-class head for the
  target task with only 20 labels. Three options follow: freeze the backbone and train only the head; fine-tune
  everything with a small learning rate for the backbone, a larger one for the head and a warm-up then cosine
  schedule; or use one high learning rate everywhere, which overwrites the pretrained features.
visual_caption: Keep the backbone, replace the head, and change pretrained weights slowly or not at all.
references:
  - {resource: fastai-course, role: primary, note: "The course is built around fine-tuning pretrained models and explains freezing, unfreezing and learning-rate choices."}
  - {resource: yt-campusx-100-days-dl, role: supplementary, note: "The series covers transfer learning and pretrained CNNs in Hindi."}
  - {resource: yt-campusx-pytorch, role: supplementary, note: "Practical PyTorch videos (Hindi) for the training-loop mechanics used here."}
walkthrough: |
  import copy, math
  import numpy as np
  import torch
  from torch import nn
  from sklearn.datasets import load_digits
  from sklearn.model_selection import train_test_split

  digits = load_digits()                                   # 1797 8x8 images, ships with scikit-learn
  X = torch.tensor(digits.images / 16.0, dtype=torch.float32).unsqueeze(1)    # (N, 1, 8, 8)
  y = torch.tensor(digits.target)
  src, tgt = train_test_split(np.arange(len(y)), train_size=0.5, stratify=y, random_state=0)

  # Source task: 10-way digit classification on half the images (plenty of labels).
  # Target task: a NEW label, "is the digit prime?", on the other half, with 2 labelled images per digit.
  IS_PRIME = torch.tensor([0, 0, 1, 1, 0, 1, 0, 1, 0, 0])
  X_src, y_src = X[src], y[src]
  X_tgt, y_tgt, digit_tgt = X[tgt], IS_PRIME[y[tgt]], y[tgt]

  def make_backbone():
      return nn.Sequential(
          nn.Conv2d(1, 16, 3, padding=1), nn.BatchNorm2d(16), nn.ReLU(),
          nn.Conv2d(16, 32, 3, padding=1), nn.BatchNorm2d(32), nn.ReLU(), nn.MaxPool2d(2),
          nn.Flatten(), nn.Linear(32 * 4 * 4, 64), nn.ReLU())                 # image -> 64 features

  def accuracy(model, X, y):
      model.eval()
      with torch.no_grad():
          return (model(X).argmax(1) == y).float().mean().item()

  def fit(model, X, y, param_groups, epochs, batch=32, warmup=0, frozen=None, X_val=None, y_val=None):
      opt = torch.optim.AdamW(param_groups, weight_decay=1e-4)
      total = epochs * math.ceil(len(y) / batch)
      def lr_factor(step):                                 # linear warm-up, then cosine decay towards 0
          if step < warmup:
              return (step + 1) / warmup
          return 0.5 * (1 + math.cos(math.pi * (step - warmup) / max(1, total - warmup)))
      sched = torch.optim.lr_scheduler.LambdaLR(opt, lr_factor)   # scales every group's own base LR
      best, best_state = -1.0, None
      for _ in range(epochs):
          model.train()
          if frozen is not None:
              frozen.eval()                                # model.train() flipped it back; keep BN stats fixed
          for b in torch.randperm(len(y)).split(batch):
              opt.zero_grad()
              nn.functional.cross_entropy(model(X[b]), y[b]).backward()
              opt.step()
              sched.step()                                 # once per optimiser step, as `total` assumes
          if X_val is not None and (acc := accuracy(model, X_val, y_val)) > best:
              best, best_state = acc, copy.deepcopy(model.state_dict())
      if best_state is not None:
          model.load_state_dict(best_state)                # keep the best validation epoch
      return model

  # 1. Pre-train backbone + 10-way head on the source task; save ONLY the backbone
  torch.manual_seed(0)
  pre = nn.Sequential(make_backbone(), nn.Linear(64, 10))
  fit(pre, X_src, y_src, [{"params": pre.parameters(), "lr": 3e-3}], epochs=15, warmup=20)
  print(f"source task: train acc {accuracy(pre, X_src, y_src):.3f}")
  torch.save(pre[0].state_dict(), "backbone.pt")

  def new_model(pretrained):
      torch.manual_seed(1)
      backbone = make_backbone()
      if pretrained:
          backbone.load_state_dict(torch.load("backbone.pt", weights_only=True))
      return nn.Sequential(backbone, nn.Linear(64, 2))    # fresh head: the target has different classes

  def run(method, Xf, yf, Xv, yv):
      m = new_model(pretrained=method != "scratch")
      bb, head = m[0], m[1]
      if method == "scratch":
          return fit(m, Xf, yf, [{"params": m.parameters(), "lr": 3e-3}], 60, X_val=Xv, y_val=yv)
      if method == "frozen":                               # linear probe: only the head learns
          for p in bb.parameters():
              p.requires_grad = False
          return fit(m, Xf, yf, [{"params": head.parameters(), "lr": 1e-2}], 60, frozen=bb, X_val=Xv, y_val=yv)
      if method == "fine-tune, one high LR":
          return fit(m, Xf, yf, [{"params": m.parameters(), "lr": 1e-2}], 60, X_val=Xv, y_val=yv)
      return fit(m, Xf, yf, [{"params": bb.parameters(), "lr": 3e-4},     # gentle on pretrained weights
                             {"params": head.parameters(), "lr": 1e-2}],  # fast for the new head
                 60, warmup=10, X_val=Xv, y_val=yv)

  # 2. Five different 20-image training sets; report mean and range, not one lucky split
  methods = ["scratch", "frozen", "fine-tune, one high LR", "fine-tune, 2 LRs + warm-up/cosine"]
  scores = {k: [] for k in methods}
  for split in range(5):
      few, rest = train_test_split(np.arange(len(y_tgt)), train_size=20, stratify=digit_tgt, random_state=split)
      val, test = train_test_split(rest, train_size=50, stratify=y_tgt[rest], random_state=split)
      for k in methods:
          model = run(k, X_tgt[few], y_tgt[few], X_tgt[val], y_tgt[val])
          scores[k].append(accuracy(model, X_tgt[test], y_tgt[test]))
  for k, s in scores.items():
      print(f"{k:34} test acc mean {np.mean(s):.3f}  (min {min(s):.3f}, max {max(s):.3f})")

  # Output (one run, CPU; PyTorch 2.15, scikit-learn 1.9.1; numbers can differ slightly between versions and machines):
  # source task: train acc 1.000
  # scratch                            test acc mean 0.851  (min 0.807, max 0.877)
  # frozen                             test acc mean 0.950  (min 0.937, max 0.961)
  # fine-tune, one high LR             test acc mean 0.864  (min 0.789, max 0.920)
  # fine-tune, 2 LRs + warm-up/cosine  test acc mean 0.950  (min 0.929, max 0.966)
guided_exercise: >
  Run the script (about ten seconds on our CPU; it varies by machine). With 20 labelled images, the frozen
  backbone and gentle fine-tuning both averaged 0.950 test accuracy against 0.851 from scratch, and the
  frozen version had the narrowest range. Fine-tuning everything at 1e-2 averaged only 0.864, barely better
  than scratch, with one split as low as 0.789: large updates through a randomly initialised head overwrote what
  the backbone had learned. Now count parameters with `sum(p.numel() for p in m.parameters())`: the whole model
  has 37,858 and the head 130, so the probe learns 130 numbers from 20 images. Next delete the `frozen.eval()`
  line and train the frozen model again: in our run accuracy hardly changed (same-style images on both sides),
  but `torch.equal(m[0][1].running_mean, saved["1.running_mean"])` turned from True to False - the "frozen"
  backbone was quietly changing its BatchNorm statistics, which hurts much more when the target images look
  different. Last, raise the training set to 50 images (`train_size=50`): we saw scratch rise to 0.901,
  frozen to 0.964 and gentle fine-tuning to 0.956. The gap shrinks as labels grow.
independent_exercise: >
  Build a target task that is less related to the source: pre-train on digits 0-4 only and use digits 5-9
  (relabelled 0-4) as the target, with 10 labelled images per class. Run the same four methods over five splits.
  In our run of this variant the frozen backbone fell to about 0.76 while scratch reached about 0.94 - negative
  transfer, because features learned to tell 0-4 apart did not separate 5-9. Then try transferring only the
  convolution layers (drop the dense layer from the saved backbone and put a `Linear(512, 5)` head on the
  flattened features) and report whether the earlier, more general layers transfer better. Report your own numbers
  with mean and range.
quiz:
  - id: q.mleadv.9
    stem: Why give the pretrained backbone a smaller learning rate than the new head when fine-tuning?
    options: ["PyTorch requires different rates per layer", "The backbone's weights are already useful and large updates, driven by a random new head, would overwrite them; the head starts from nothing and must move fast", "Smaller rates make the backbone train faster", "The head has more parameters"]
    answer: 1
    explanation: Discriminative learning rates protect learned features while the head catches up. One high rate everywhere scored 0.864 against 0.950 in the walkthrough.
  - id: q.mleadv.10
    stem: You set `requires_grad = False` on every backbone parameter but leave the backbone in training mode. The backbone has BatchNorm layers. What still changes during training?
    options: ["Nothing, the backbone is frozen", "The convolution weights", "The BatchNorm running mean and variance, which update on every forward pass in training mode", "The head's output size"]
    answer: 2
    explanation: Running statistics are buffers, not parameters, so requires_grad does not touch them. Call `.eval()` on the frozen part after every `model.train()`.
  - id: q.mleadv.11
    stem: A backbone pretrained on digits 0-4 gives a frozen-probe accuracy of 0.76 on digits 5-9, while training from scratch gives 0.94. What is the best reading?
    options: ["Negative transfer: the source features do not fit the target, so use a more related or broader source, transfer earlier layers, or fine-tune more", "The test set is broken", "Frozen probes always beat scratch, so this must be a bug in scratch", "Raise the head's learning rate to 1.0"]
    answer: 0
    explanation: Transfer helps only when the source taught features the target needs. Always compare with a from-scratch baseline on the same splits.
  - id: q.mleadv.12
    stem: A cosine schedule's total length is set in optimiser steps (epochs x batches per epoch), but `sched.step()` is called once per epoch. What happens?
    options: ["The learning rate decays too fast", "Training crashes", "Nothing; the two are equivalent", "The learning rate barely decays, because the schedule thinks training has only just started when it ends"]
    answer: 3
    explanation: The schedule's clock counts calls to step(). Call it at the same granularity you used to compute the total, here once per optimiser step.
assignment: >
  Write `transfer(backbone_path, make_backbone, n_features, n_classes, X_few, y_few, X_val, y_val, mode)` where
  mode is "frozen" or "fine-tune", that loads the backbone, attaches a new head, trains with the correct freezing
  or per-group learning rates and returns the best-validation model. Use it on a task of your own built from
  `load_digits` (for example "has a closed loop", or a domain shift such as images shifted by one pixel), and
  write a short table comparing it with a from-scratch model over at least five splits.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Backbone, head and what to transfer

A network that solved one task holds two things: general features in its early and middle layers, and a head
that maps those features to that task's classes. Transfer learning keeps the first and replaces the second.
Save only the backbone's `state_dict`, build the new model with the same backbone code, load the weights with
`weights_only=True`, and attach a head sized for the new classes. Real projects download a backbone (for
example from torchvision or Hugging Face); here we train our own so everything runs offline and you can see
exactly what it learned.

## Freeze or fine-tune

Freezing (`requires_grad = False`, plus `.eval()` on any part with BatchNorm or dropout) turns the backbone into
a fixed feature extractor. It is fast, needs few labels and cannot damage the backbone, which makes it the right
first try. Fine-tuning everything adapts the features too and usually wins once you have more labels or the
target looks different from the source. Give the backbone a learning rate several times smaller than the head,
warm up from a tiny rate for the first steps while the random head settles, then decay with a cosine schedule.
A common middle path is to train the head frozen first, then unfreeze and fine-tune.

## Measuring transfer honestly

With 20 labels one split can be lucky, so repeat over several splits and report the mean and range, with the
same splits for every method. Always include a from-scratch baseline: transfer from an unrelated source can be
worse than nothing (negative transfer), and a too-high learning rate can erase the benefit. Keep a validation
set for early stopping and choices, and touch the test rows only to report. In a real few-shot setting your
validation set is small too, so treat close results as ties.
