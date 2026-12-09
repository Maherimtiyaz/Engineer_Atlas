---
id: lesson.mle.pytorch-training-loop
title: PyTorch tensors, autograd, nn.Module and the training loop
type: text
track: ai-ml
topics: [PyTorch, Neural networks, Deep learning]
est_min: 50
objectives:
  - Create tensors with the right shape and dtype and convert NumPy data into them.
  - Use autograd to compute gradients, and explain why gradients must be zeroed before each backward pass.
  - Define a model as an nn.Module and train it with the five-step loop - forward, loss, zero_grad, backward, step.
  - Predict with the model in eval mode inside torch.no_grad().
prerequisites: [lesson.mle.numpy-neural-net-backprop]
real_world: >
  PyTorch is the most widely used framework for deep learning research and much of production, and the same
  five-step loop trains everything from this tiny network to large language models. Reading and writing that
  loop fluently is the base skill for fine-tuning a model, debugging a training run or reviewing ML code.
visual: |
  for step in range(N):
      logits = model(X)              1. forward      builds a graph of operations
      loss = loss_fn(logits, y)      2. loss
      opt.zero_grad()                3. clear        p.grad = 0 for every parameter
      loss.backward()                4. backward     autograd fills p.grad (the NumPy backward() you wrote)
      opt.step()                     5. update       p -= lr * p.grad
visual_alt: >
  The training loop has five steps in order: run the model forward to get logits, compute the loss, clear the
  old gradients, call backward so autograd fills each parameter's gradient, and call the optimiser's step to
  update every parameter.
visual_caption: Autograd replaces the backward function you wrote by hand; the rest of the loop is the same.
references:
  - {resource: yt-campusx-pytorch, role: primary, note: "The tensors, autograd, nn.Module and training pipeline videos (Hindi) match this lesson."}
  - {resource: fastai-course, role: supplementary, note: "Shows the same training loop from a practical, code-first angle."}
walkthrough: |
  # pip install torch scikit-learn   (the CPU build is enough)
  import torch
  from torch import nn
  from sklearn.datasets import make_moons

  torch.manual_seed(0)

  # 1. Tensors and autograd: PyTorch records operations and differentiates them for you
  w = torch.tensor(3.0, requires_grad=True)
  f = w ** 2 + 2 * w                    # df/dw = 2w + 2 = 8 at w = 3
  f.backward()
  print("df/dw =", w.grad.item())

  # 2. The same moons problem as the NumPy lesson
  X_np, y_np = make_moons(n_samples=400, noise=0.2, random_state=0)
  X = torch.tensor(X_np, dtype=torch.float32)            # shape (400, 2)
  y = torch.tensor(y_np, dtype=torch.float32).unsqueeze(1)  # shape (400, 1)
  print(X.shape, X.dtype, y.shape)

  class MoonNet(nn.Module):
      def __init__(self, hidden=16):
          super().__init__()
          self.layers = nn.Sequential(nn.Linear(2, hidden), nn.Tanh(), nn.Linear(hidden, 1))

      def forward(self, x):
          return self.layers(x)         # raw scores (logits), no sigmoid here

  model = MoonNet()
  print("parameters:", sum(p.numel() for p in model.parameters()))
  loss_fn = nn.BCEWithLogitsLoss()      # sigmoid + cross-entropy in one, numerically stable
  opt = torch.optim.SGD(model.parameters(), lr=0.5)

  for step in range(2001):
      logits = model(X)                 # 1. forward
      loss = loss_fn(logits, y)         # 2. loss
      opt.zero_grad()                   # 3. clear old gradients
      loss.backward()                   # 4. backprop fills p.grad for every parameter
      opt.step()                        # 5. update: p -= lr * p.grad
      if step % 500 == 0:
          acc = ((logits > 0).float() == y).float().mean().item()
          print(f"step {step:4}  loss {loss.item():.3f}  accuracy {acc:.2f}")

  model.eval()
  with torch.no_grad():                 # no graph needed for predictions
      probs = torch.sigmoid(model(torch.tensor([[0.0, 1.0], [1.0, -0.5]])))
  print("P(class 1):", [round(p, 3) for p in probs.squeeze().tolist()])

  # Output (PyTorch 2.15 CPU; training accuracy; numbers can differ slightly between versions):
  # df/dw = 8.0
  # torch.Size([400, 2]) torch.float32 torch.Size([400, 1])
  # parameters: 65
  # step    0  loss 0.679  accuracy 0.80
  # step  500  loss 0.140  accuracy 0.95
  # step 1000  loss 0.100  accuracy 0.96
  # step 1500  loss 0.092  accuracy 0.96
  # step 2000  loss 0.089  accuracy 0.96
  # P(class 1): [0.06, 0.943]
guided_exercise: >
  Run the script and compare it with the NumPy lesson: the same data, the same 2-16-1 shape and nearly the
  same final loss, but no hand-written backward pass. Check the parameter count yourself (2x16 + 16 + 16x1 + 1
  = 65). Next, see why `zero_grad` exists: in the autograd part, compute `f` and call `f.backward()` twice in a
  row, printing `w.grad` each time. We got 8.0 then 16.0, because PyTorch adds new gradients to the old ones
  instead of replacing them. Finally remove `nn.Tanh()` from the model. In our run training accuracy stopped
  at 0.88, close to logistic regression, because two linear layers with nothing between them are one linear
  model.
independent_exercise: >
  Rewrite the loop to use `torch.optim.Adam(model.parameters(), lr=0.01)` and compare the loss after 500 steps
  with SGD. Then split the data with `train_test_split` before making tensors, train on the training part only,
  and print test accuracy using `model.eval()` and `torch.no_grad()`. Save the trained weights with
  `torch.save(model.state_dict(), "moons.pt")`, load them into a fresh `MoonNet()` and check it gives the
  same predictions.
quiz:
  - id: q.mledeep.5
    stem: Why does the training loop call `opt.zero_grad()` every step?
    options: ["It resets the weights", "PyTorch adds each backward pass's gradients to `.grad`, so old gradients must be cleared first", "It lowers the learning rate", "It is only needed on GPUs"]
    answer: 1
    explanation: Gradients accumulate by design (useful for some tricks). In a normal loop, forgetting to clear them mixes old steps into new ones.
  - id: q.mledeep.6
    stem: The model returns logits and the loss is `BCEWithLogitsLoss`. Where should the sigmoid go?
    options: ["In the model's forward, as well", "Nowhere during training; the loss applies it internally. Apply it yourself only when you want probabilities", "After loss.backward()", "Before the first Linear layer"]
    answer: 1
    explanation: Adding a sigmoid in the model too would apply it twice. Combining sigmoid and cross-entropy in the loss is also more numerically stable.
  - id: q.mledeep.7
    stem: What does `with torch.no_grad():` do around prediction code?
    options: ["Makes predictions more accurate", "Stops autograd recording operations, which saves memory and time when you will not call backward", "Freezes the weights permanently", "Switches to the GPU"]
    answer: 1
    explanation: Prediction never needs gradients. Pair it with `model.eval()`, which switches layers such as dropout to inference behaviour.
  - id: q.mledeep.8
    stem: You build `torch.tensor(y_np)` from a NumPy array of 0s and 1s and pass it to `BCEWithLogitsLoss` with float logits of shape (400, 1). What two fixes are usually needed?
    options: ["None", "Convert to float32 and add a dimension so the shape is (400, 1), as with `.float().unsqueeze(1)`", "Convert to int64 and flatten", "Move it to the GPU"]
    answer: 1
    explanation: The loss needs float targets with the same shape as the logits. Shape and dtype mismatches are the most common PyTorch errors.
assignment: >
  Write a reusable `fit(model, X, y, lr, steps)` function that runs the five-step loop and returns a list of
  losses, and `predict_proba(model, X)` that uses eval mode and no_grad. Train MoonNet with hidden sizes 4, 16
  and 64 and write a short note comparing their final training loss and test accuracy.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Tensors and autograd

A tensor is PyTorch's array: like a NumPy array, but it can track gradients and run on a GPU. Check `.shape`
and `.dtype` often; models expect `float32` features, and most errors are a shape or dtype mismatch. Create a
tensor with `requires_grad=True` and PyTorch records every operation on it. Calling `.backward()` on a scalar
result walks that record backwards and stores each gradient in `.grad`, which is the backprop you wrote by
hand in NumPy. Gradients add up across backward calls, so they must be cleared each step.

## nn.Module

A model is a class that inherits from `nn.Module`: create layers in `__init__` and say how data flows through
them in `forward`. Layers such as `nn.Linear` create and register their own weights, so `model.parameters()`
lists everything the optimiser should update. `nn.Sequential` chains layers when the flow is a straight line.
Return raw scores (logits) and let the loss function apply the sigmoid.

## The training loop

Every step does the same five things: forward, loss, `zero_grad`, `backward`, `step`. The optimiser holds the
learning rate and the update rule; SGD is the plain `p -= lr * p.grad`, and Adam adapts the step size per
parameter. For predictions, call `model.eval()` and wrap the code in `torch.no_grad()`. Set `torch.manual_seed`
so the starting weights, and your results, repeat.
