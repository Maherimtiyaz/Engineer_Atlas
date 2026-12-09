---
id: lesson.mle.numpy-neural-net-backprop
title: A neural network from scratch in NumPy with backpropagation
type: text
track: ai-ml
topics: [Neural networks, Deep learning]
est_min: 55
objectives:
  - Write the forward pass of a two-layer network (linear, tanh, linear, sigmoid) with NumPy matrix operations.
  - Derive and code the backward pass with the chain rule, and check one gradient against a finite difference.
  - Train the network with gradient descent and explain why the hidden layer lets it fit a curved boundary.
prerequisites: [lesson.mle.derivatives-gradient-descent, lesson.mle.linear-logistic-regression]
real_world: >
  Every deep learning framework does exactly what this lesson does, just faster and for millions of
  parameters. Engineers who have written backprop once can read a training bug - a loss that will not fall,
  gradients that vanish or explode - as a fact about the maths rather than a mystery, and gradient checking is
  still how new layers are tested.
visual: |
  forward ─────────────────────────────────────────────────────────────►
  X (n,2) ─► X@W1+b1 ─► tanh ─► h (n,16) ─► h@W2+b2 ─► sigmoid ─► p (n,1) ─► loss(p, y)
             W1 (2,16)                       W2 (16,1)
  ◄───────────────────────────────────────────────────────────── backward
  dW1 = X.T @ dz1   dz1 = (dz2 @ W2.T) * (1 - h**2)   dW2 = h.T @ dz2   dz2 = (p - y) / n
visual_alt: >
  The forward pass goes left to right: inputs of shape n by 2 are multiplied by W1, passed through tanh to a
  hidden layer of 16 values, multiplied by W2 and passed through a sigmoid to a probability, which the loss
  compares with the label. The backward pass goes right to left, computing each gradient from the one after it
  with the chain rule.
visual_caption: Backprop runs the forward pass in reverse, reusing what the forward pass computed.
references:
  - {resource: yt-3b1b-calculus, role: supplementary, note: "The chain rule videos give the intuition behind every line of the backward pass."}
  - {resource: yt-campusx-100-days-dl, role: primary, note: "The early videos on perceptrons, loss functions and backpropagation (Hindi) cover this lesson step by step."}
  - {resource: numpy-beginners, role: supplementary, note: "Refresh array shapes, matrix products and broadcasting if the shapes here are unclear."}
walkthrough: |
  import numpy as np
  from sklearn.datasets import make_moons

  X, y = make_moons(n_samples=400, noise=0.2, random_state=0)   # 2 features, two curved classes
  y = y.reshape(-1, 1)
  rng = np.random.default_rng(0)
  W1, b1 = rng.normal(0, 1, (2, 16)), np.zeros((1, 16))
  W2, b2 = rng.normal(0, 1, (16, 1)) * 0.25, np.zeros((1, 1))

  def sigmoid(z):
      return 1 / (1 + np.exp(-z))

  def forward(X):
      h = np.tanh(X @ W1 + b1)          # hidden layer, shape (n, 16)
      p = sigmoid(h @ W2 + b2)          # probability of class 1, shape (n, 1)
      return h, p

  def loss(p, y):                       # binary cross-entropy
      p = np.clip(p, 1e-9, 1 - 1e-9)
      return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))

  def backward(X, y, h, p):
      n = len(X)
      dz2 = (p - y) / n                 # dLoss/d(pre-sigmoid), for sigmoid + cross-entropy
      dW2, db2 = h.T @ dz2, dz2.sum(0, keepdims=True)
      dh = dz2 @ W2.T
      dz1 = dh * (1 - h ** 2)           # derivative of tanh
      dW1, db1 = X.T @ dz1, dz1.sum(0, keepdims=True)
      return dW1, db1, dW2, db2

  # Gradient check: compare one backprop gradient with a finite difference
  h, p = forward(X)
  dW1 = backward(X, y, h, p)[0]
  eps = 1e-6
  W1[0, 0] += eps; up = loss(forward(X)[1], y)
  W1[0, 0] -= 2 * eps; down = loss(forward(X)[1], y)
  W1[0, 0] += eps
  print(f"backprop {dW1[0, 0]:.6f}  numeric {(up - down) / (2 * eps):.6f}")

  lr = 0.5
  for step in range(2001):
      h, p = forward(X)
      dW1, db1, dW2, db2 = backward(X, y, h, p)
      W1 -= lr * dW1; b1 -= lr * db1; W2 -= lr * dW2; b2 -= lr * db2
      if step % 500 == 0:
          acc = ((p > 0.5) == y).mean()
          print(f"step {step:4}  loss {loss(p, y):.3f}  accuracy {acc:.2f}")

  # Output (NumPy 2.5; training accuracy, on the same 400 rows):
  # backprop 0.011705  numeric 0.011705
  # step    0  loss 0.667  accuracy 0.52
  # step  500  loss 0.123  accuracy 0.95
  # step 1000  loss 0.094  accuracy 0.96
  # step 1500  loss 0.088  accuracy 0.97
  # step 2000  loss 0.086  accuracy 0.97
guided_exercise: >
  Run the script and check that the two gradient numbers match. Then plant a bug: change the tanh
  derivative `(1 - h ** 2)` to `(1 - h)` and run again. In our run the check printed 0.011051 against
  0.011705 - a mismatch like that is how you catch a wrong backward pass before wasting hours training.
  Undo the bug. Next shrink the hidden layer from 16 to 2 units (change all three 16s): our training accuracy
  stopped at 0.89. Finally set `lr = 0.01` with 16 units: after 2000 steps we were still at 0.88, because
  each step was too small. For comparison, a plain `LogisticRegression` on these rows scored 0.875, since it
  can only draw a straight line.
independent_exercise: >
  Hold out 25% of the moons rows with `train_test_split`, train only on the rest, and print test accuracy at the
  end. Then add a second hidden layer (16 to 16, tanh) and write its backward step yourself. Gradient-check
  one weight in each layer before training, and report whether the deeper network helps on the test rows.
quiz:
  - id: q.mledeep.1
    stem: Why does the network need the tanh between its two linear layers?
    options: ["It speeds up training", "Two linear layers with nothing between them collapse into one linear layer, which can only draw a straight boundary", "tanh normalises the inputs", "Backprop requires tanh"]
    answer: 1
    explanation: W2(W1 x) is just (W2 W1) x. The non-linearity is what lets the network bend the boundary around the moons.
  - id: q.mledeep.2
    stem: In the backward pass, `dW2 = h.T @ dz2`. What has to be true about the shapes?
    options: ["h is (n,16) and dz2 is (n,1), so h.T @ dz2 is (16,1), the same shape as W2", "They must both be square", "dz2 must have 16 columns", "Shapes do not matter in NumPy"]
    answer: 0
    explanation: Every gradient has the same shape as the parameter it updates. Checking shapes catches many backprop bugs.
  - id: q.mledeep.3
    stem: A gradient check prints backprop 0.0110 and numeric 0.0117. What should you conclude?
    options: ["Rounding error; carry on", "The backward pass has a bug; find it before training", "The learning rate is too high", "The finite difference is always wrong"]
    answer: 1
    explanation: With a central difference and a small epsilon the two should agree to several digits. A gap that large points to a wrong derivative.
  - id: q.mledeep.4
    stem: What does one gradient descent step do to each weight?
    options: ["Sets it to its gradient", "Moves it a small step in the direction that lowers the loss: w = w - lr * dw", "Moves it towards zero", "Adds the gradient to it"]
    answer: 1
    explanation: The gradient points uphill on the loss, so we step the other way, scaled by the learning rate.
assignment: >
  Turn the script into a small `TwoLayerNet` class with `forward`, `backward`, `step(lr)` and `predict`
  methods, plus a test that runs the gradient check on three random weights and fails if the relative error is
  above 1e-5. Train it on `make_circles` and report train and test accuracy.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## The forward pass

A layer is a matrix product plus a bias: `X @ W1 + b1` turns each row of 2 features into 16 numbers. A
non-linear activation such as tanh then bends those numbers. A second layer maps the 16 hidden values to one
score, and a sigmoid turns the score into a probability. Without the activation, stacking layers would add
nothing: the whole network would still be one linear model. Binary cross-entropy is the loss, the same one
logistic regression minimises.

## Backpropagation

To improve, we need the gradient of the loss with respect to every weight. Backprop applies the chain rule
from the loss backwards, layer by layer. For sigmoid with cross-entropy the gradient at the output score
simplifies to `(p - y) / n`. Each layer then passes a gradient back through its weights (`dz2 @ W2.T`) and
through its activation (tanh's derivative is `1 - tanh^2`). Every gradient has the same shape as its
parameter, which is a quick check on your code. A gradient check, nudging one weight up and down and
measuring the loss, confirms the maths.

## Training

Gradient descent repeats: forward, loss, backward, then `w -= lr * dw` for every parameter. The learning rate
sets the step size. Too small and training crawls, too large and the loss can jump around or blow up. Set the
random seed so the starting weights, and therefore the results, repeat. The accuracies here are on training
rows; the next lessons add a validation set to see how well the network does on new data.
