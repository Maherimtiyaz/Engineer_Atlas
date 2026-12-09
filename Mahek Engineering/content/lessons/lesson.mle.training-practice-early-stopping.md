---
id: lesson.mle.training-practice-early-stopping
title: "Training practice: batches, learning rate, validation and early stopping"
type: text
track: ai-ml
topics: [Deep learning, PyTorch, Model evaluation]
est_min: 55
objectives:
  - Split data into training, validation and test sets and say what each one is for.
  - Train in mini-batches with a DataLoader and explain what an epoch is.
  - Recognise a learning rate that is too high or too low from the loss values.
  - Add early stopping that keeps the weights from the best validation epoch.
prerequisites: [lesson.mle.pytorch-training-loop]
real_world: >
  Training a network is mostly managing a run: picking a learning rate, watching validation loss, deciding when
  to stop and which checkpoint to keep. Production training jobs save the best checkpoint by validation score
  for exactly the reason shown here - the last epoch is often not the best one, and a model that memorised
  its training data fails quietly on real users.
visual: |
  loss
   │ ╲                                   ── train loss keeps falling
   │  ╲  ___                             ·· validation loss
   │   ╲╱   ‾‾··..
   │    ╲       ··....··········        <- the model starts memorising
   │     ╲__     ▲
   │        ‾‾‾──┼──────────────
   └─────────────┼──────────────── epoch
             best epoch: save these weights;
             stop after `patience` epochs with no improvement
visual_alt: >
  A sketch of loss against epochs. Training loss keeps falling. Validation loss falls at first, reaches its
  lowest point at the best epoch, and then rises as the model starts memorising the training rows. Early
  stopping saves the weights from the best epoch and stops once validation loss has not improved for a set
  number of epochs.
visual_caption: Validation loss, not training loss, tells you when to stop and which weights to keep.
references:
  - {resource: yt-campusx-100-days-dl, role: primary, note: "The videos on improving neural networks (Hindi) cover early stopping, batch size and learning rate."}
  - {resource: yt-campusx-pytorch, role: supplementary, note: "The Dataset and DataLoader videos show mini-batch training in PyTorch."}
  - {resource: google-mlcc, role: supplementary, note: "The material on training, validation and test sets explains why three splits are needed."}
walkthrough: |
  import copy
  import torch
  from torch import nn
  from torch.utils.data import TensorDataset, DataLoader
  from sklearn.datasets import make_classification
  from sklearn.model_selection import train_test_split
  from sklearn.preprocessing import StandardScaler

  torch.manual_seed(0)
  X, y = make_classification(n_samples=600, n_features=20, n_informative=5, flip_y=0.1, random_state=0)
  X_tr, X_rest, y_tr, y_rest = train_test_split(X, y, test_size=0.5, random_state=0)
  X_val, X_te, y_val, y_te = train_test_split(X_rest, y_rest, test_size=0.5, random_state=0)
  scaler = StandardScaler().fit(X_tr)                       # fit on training rows only

  def tensors(X, y):
      return (torch.tensor(scaler.transform(X), dtype=torch.float32),
              torch.tensor(y, dtype=torch.float32).unsqueeze(1))

  train_ds = TensorDataset(*tensors(X_tr, y_tr))
  X_val_t, y_val_t = tensors(X_val, y_val)
  X_te_t, y_te_t = tensors(X_te, y_te)
  loader = DataLoader(train_ds, batch_size=32, shuffle=True)  # 300 rows -> 10 batches per epoch

  def evaluate(model, X, y):
      model.eval()
      with torch.no_grad():
          logits = model(X)
          return nn.functional.binary_cross_entropy_with_logits(logits, y).item(), \
                 ((logits > 0).float() == y).float().mean().item()

  def train(lr, max_epochs=200, patience=10):
      torch.manual_seed(0)
      model = nn.Sequential(nn.Linear(20, 128), nn.ReLU(), nn.Linear(128, 128), nn.ReLU(), nn.Linear(128, 1))
      opt = torch.optim.Adam(model.parameters(), lr=lr)
      loss_fn = nn.BCEWithLogitsLoss()
      best_loss, best_state, best_epoch, waited = float("inf"), None, 0, 0
      for epoch in range(1, max_epochs + 1):
          model.train()
          for xb, yb in loader:                             # one optimiser step per batch
              opt.zero_grad()
              loss_fn(model(xb), yb).backward()
              opt.step()
          val_loss, _ = evaluate(model, X_val_t, y_val_t)
          if val_loss < best_loss:
              best_loss, best_state, best_epoch, waited = val_loss, copy.deepcopy(model.state_dict()), epoch, 0
          else:
              waited += 1
              if waited == patience:                        # early stopping
                  break
      final_train = evaluate(model, *train_ds.tensors)
      final_val = evaluate(model, X_val_t, y_val_t)
      model.load_state_dict(best_state)                     # roll back to the best epoch
      return model, epoch, best_epoch, best_loss, final_train, final_val

  for lr in [1.0, 1e-3, 1e-5]:
      model, stopped, best, best_val, tr, va = train(lr)
      print(f"lr={lr:<6} stopped {stopped:3}  best epoch {best:3} (val loss {best_val:.3f})  "
            f"at stop: train loss {tr[0]:.3f}, val loss {va[0]:.3f}")

  model, *_ = train(1e-3)
  print("test accuracy of best model: %.2f" % evaluate(model, X_te_t, y_te_t)[1])

  # Output (PyTorch 2.15 CPU, scikit-learn 1.9; numbers can differ slightly between versions):
  # lr=1.0    stopped  22  best epoch  12 (val loss 7.328)  at stop: train loss 0.599, val loss 7.377
  # lr=0.001  stopped  17  best epoch   7 (val loss 0.417)  at stop: train loss 0.145, val loss 0.495
  # lr=1e-05  stopped 200  best epoch 200 (val loss 0.527)  at stop: train loss 0.479, val loss 0.527
  # test accuracy of best model: 0.80
guided_exercise: >
  Run the script and read the three learning rates. At 1.0 the steps are so large that the best validation
  loss is 7.3, far worse than guessing. At 1e-5 the loss is still falling slowly after all 200 epochs, so the
  run never stops early. At 1e-3 validation loss is lowest at epoch 7; by epoch 17 training loss has fallen to
  0.145 while validation loss has risen to 0.495 - the network is memorising. Now turn early stopping off by
  calling `train(1e-3, patience=10**9)`: in our run the final epoch reached a training loss of about 0.000 and
  a validation loss of 2.07, though the best epoch was still 7. Then rebuild `loader` with `batch_size` 8 and
  300 (full batch) and rerun lr 1e-3. We saw best validation losses of 0.412 and 0.443, and the full-batch
  run needed 30 epochs to reach its best, because it takes only one step per epoch.
independent_exercise: >
  Add a learning rate scheduler, `torch.optim.lr_scheduler.ReduceLROnPlateau(opt, patience=3)`, and call
  `scheduler.step(val_loss)` once per epoch. Compare its best validation loss and test accuracy with the plain
  lr=1e-3 run. Then add `nn.Dropout(0.3)` after each ReLU and check whether the gap between training and
  validation loss at the best epoch gets smaller. Report every number from your own run.
quiz:
  - id: q.mledeep.9
    stem: Why use a separate validation set for early stopping instead of the test set?
    options: ["The test set is too small", "Choosing the stopping epoch is a decision tuned on data; if you tune on the test set, its score is no longer an honest estimate", "Validation sets train faster", "PyTorch requires it"]
    answer: 1
    explanation: Anything you choose by looking at a set leaks into that set's score. Keep the test set for one final measurement.
  - id: q.mledeep.10
    stem: 300 training rows, `batch_size=32`. How many optimiser steps happen in one epoch?
    options: ["1", "10 (the last batch has 12 rows)", "32", "300"]
    answer: 1
    explanation: An epoch is one pass over the training data. 300 / 32 rounds up to 10 batches, one step each.
  - id: q.mledeep.11
    stem: Training loss falls every epoch but validation loss has risen for the last 10 epochs. What should you do?
    options: ["Train longer", "Stop and keep the weights from the epoch with the lowest validation loss", "Raise the learning rate", "Evaluate on the training set instead"]
    answer: 1
    explanation: The model is overfitting. Early stopping with a saved best checkpoint keeps the version that generalised best.
  - id: q.mledeep.12
    stem: The loss jumps to huge values or becomes nan in the first few epochs. What is the most likely cause?
    options: ["The learning rate is too high", "The batch size is too large", "Too few epochs", "The validation set is too small"]
    answer: 0
    explanation: Steps that are too large overshoot the minimum and can make the loss grow. Lower the learning rate, often by a factor of 10.
assignment: >
  Package the training code as `train_with_early_stopping(model, train_loader, val_data, lr, patience)` that
  returns the best model and a history of train and validation loss per epoch. Use it on a dataset of your
  choice (for example `load_breast_cancer`), try three learning rates and two batch sizes, and write a short
  table of best epoch, best validation loss and final test accuracy for the setting you would ship.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Three splits and mini-batches

Training data teaches the weights, validation data guides your decisions (learning rate, when to stop, model
size), and test data is touched once at the end for an honest score. Fit the scaler on the training rows only.
A `DataLoader` serves the training set in shuffled mini-batches; each batch gives one optimiser step, and one
pass over all batches is an epoch. Small batches give many noisy steps per epoch, the full batch gives one
smooth step, and something like 32 to 256 is a common middle ground.

## The learning rate

The learning rate is usually the most important setting. Too high and the loss jumps around, explodes or
settles far from the minimum. Too low and the loss falls so slowly that you run out of epochs. Try values a
factor of 10 apart (1e-1, 1e-2, 1e-3, ...) and compare validation loss; with Adam, 1e-3 is a common
starting point, not a guarantee.

## Early stopping

Track validation loss every epoch. When it improves, save a copy of the weights (`copy.deepcopy` of the
`state_dict`, since the live weights keep changing). When it has not improved for `patience` epochs, stop and
load the saved copy. This keeps the version of the model that generalised best and saves the time spent
memorising the training rows. Remember `model.train()` before training and `model.eval()` before evaluating,
which matters once layers such as dropout are added.
