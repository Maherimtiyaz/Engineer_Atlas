---
id: lesson.mle.derivatives-gradient-descent
title: Derivatives and gradient descent
type: text
track: ai-ml
topics: [Mathematics for ML]
est_min: 50
objectives:
  - Find the derivative of a simple function by hand and check it numerically with a central difference.
  - Explain gradient descent as repeatedly stepping against the slope, and the role of the learning rate.
  - Fit a straight line to data by writing the mean squared error loss and its gradient in NumPy.
prerequisites: [lesson.mle.vectors-matrices-numpy]
real_world: >
  Training a model means changing its parameters to make a loss smaller, and nearly every model, from linear
  regression to large neural networks, does this with some form of gradient descent. Libraries such as
  PyTorch compute the derivatives for you, but when training diverges, stalls or produces NaN, the fix comes
  from understanding what the gradient and the learning rate are doing.
visual: |
  loss
   │ ●                                   f(x) = (x - 3)^2
   │   ●                                 slope f'(x) = 2(x - 3)
   │     ●
   │        ●                            new x = x - lr * f'(x)
   │            ●  ●  ● ─►               slope < 0 left of 3: step right
   │                     ◆ minimum       slope > 0 right of 3: step left
   └──────────────────────────── x       slope = 0 at the minimum: stop
     0                   3
visual_alt: >
  A U-shaped loss curve with its minimum at x equals 3. Dots start at x equals 0 and take steps towards the
  minimum, getting smaller as the slope flattens. The update rule is new x equals x minus the learning rate
  times the slope. Left of the minimum the slope is negative, so x moves right; right of it the slope is
  positive, so x moves left.
visual_caption: Gradient descent follows the slope downhill, with steps that shrink as the slope flattens.
references:
  - {resource: yt-3b1b-calculus, role: primary, note: "Watch the early videos on what a derivative is and on the chain rule."}
  - {resource: google-mlcc, role: secondary, note: "The linear regression module covers loss, gradient descent and the learning rate."}
  - {resource: yt-campusx-maths-ml, role: secondary, note: "Calculus and optimisation topics explained for ML."}
walkthrough: |
  import numpy as np

  # 1. A derivative by hand, checked numerically.
  def f(x):
      return (x - 3) ** 2          # smallest at x = 3

  def df(x):
      return 2 * (x - 3)           # by hand: power rule and chain rule

  h = 1e-5
  for x in [0.0, 3.0, 5.0]:
      numeric = (f(x + h) - f(x - h)) / (2 * h)   # central difference
      print(f"x={x}: by hand {df(x):.4f}, numeric {numeric:.4f}")

  # 2. Gradient descent on f: step against the slope.
  x, lr = 0.0, 0.1
  for step in range(1, 31):
      x = x - lr * df(x)
      if step in (1, 2, 10, 30):
          print(f"step {step:2d}: x = {x:.4f}")

  # 3. Fit y = w*x + b to data by minimising mean squared error.
  rng = np.random.default_rng(0)
  xs = rng.uniform(0, 10, size=50)
  ys = 2.0 * xs + 1.0 + rng.normal(0, 1.0, size=50)   # true w=2, b=1, plus noise

  w, b, lr = 0.0, 0.0, 0.01
  for epoch in range(2000):
      err = (w * xs + b) - ys
      loss = np.mean(err ** 2)
      dw = 2 * np.mean(err * xs)   # d(loss)/dw
      db = 2 * np.mean(err)        # d(loss)/db
      w, b = w - lr * dw, b - lr * db
      if epoch in (0, 100, 1999):
          print(f"epoch {epoch:4d}: loss {loss:.3f}  w {w:.3f}  b {b:.3f}")
  print("closed form:", np.polyfit(xs, ys, 1).round(3))

  # Output (loss is measured before that epoch's update):
  # x=0.0: by hand -6.0000, numeric -6.0000
  # x=3.0: by hand 0.0000, numeric 0.0000
  # x=5.0: by hand 4.0000, numeric 4.0000
  # step  1: x = 0.6000
  # step  2: x = 1.0800
  # step 10: x = 2.6779
  # step 30: x = 2.9963
  # epoch    0: loss 170.636  w 1.568  b 0.231
  # epoch  100: loss 1.012  w 2.093  b 0.476
  # epoch 1999: loss 0.993  w 2.052  b 0.757
  # closed form: [2.052 0.757]
guided_exercise: >
  Do the first two steps of part 2 on paper: at x = 0 the slope is -6, so x becomes 0 - 0.1 * (-6) = 0.6;
  at 0.6 the slope is -4.8, so x becomes 1.08. Check both against the output. Then rerun part 2 with the
  learning rates 0.01, 0.5, 1.0 and 1.1 and record x after 30 steps. With this function, 0.01 is still far
  from 3 (about 1.36), 0.5 lands on 3 in one step, 1.0 bounces between 0 and 6 forever, and 1.1 moves further
  away every step (about -709). Finally set lr = 0.03 in part 3 and watch w and b blow up to huge values:
  the right learning rate depends on the scale of the data.
independent_exercise: >
  Extend part 3 to two input features: build X with shape (50, 2), weights w with shape (2,), and write the
  prediction as `X @ w + b`. Derive the gradient `dw = 2 * X.T @ err / n` and check it against a central
  difference on each weight before you trust it. Train until the loss stops falling and compare your weights
  with `np.linalg.lstsq` on X with a column of ones added.
quiz:
  - id: q.mlemath.5
    stem: What is the derivative of f(x) = 3x^2 + 2x at x = 1?
    options: ["5", "8", "6", "3"]
    answer: 1
    explanation: "f'(x) = 6x + 2, so f'(1) = 8."
  - id: q.mlemath.6
    stem: In gradient descent, why do we subtract the gradient instead of adding it?
    options: ["Subtracting is faster to compute", "The gradient points in the direction where the loss rises fastest, so we move the opposite way", "Adding would change the learning rate", "It makes no difference"]
    answer: 1
    explanation: The gradient points uphill. Stepping against it lowers the loss, at least for a small enough step.
  - id: q.mlemath.7
    stem: During training the loss grows every epoch and finally becomes NaN. What is the most likely first fix?
    options: ["Train for more epochs", "Lower the learning rate", "Add more parameters", "Remove the bias term"]
    answer: 1
    explanation: Steps that are too large overshoot the minimum by more each time, so the loss explodes. A smaller learning rate (or scaled inputs) fixes it.
  - id: q.mlemath.8
    stem: Why check a hand-written gradient with a central difference such as (f(x+h) - f(x-h)) / 2h?
    options: ["It is faster than the formula", "It catches mistakes in the derivation, because both should give nearly the same number", "Training needs both", "It removes noise from the data"]
    answer: 1
    explanation: A gradient check is slow, so it is a test, not part of training. It is the standard way to find a wrong derivative.
assignment: >
  Write `fit_line(xs, ys, lr, epochs)` that returns w, b and a list of the loss per epoch. Save a plot of loss
  against epoch to a PNG file for three learning rates (one too small, one good, one that diverges), and write
  two sentences explaining what each curve shows.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What a derivative tells you

The derivative f'(x) is the slope of f at x: how much f changes for a tiny change in x. You need only a few
rules: the derivative of x^n is n*x^(n-1), constants disappear, sums are differentiated term by term, and the
chain rule says the derivative of g(h(x)) is g'(h(x)) * h'(x). With several parameters, the gradient is the
list of partial derivatives, one per parameter.

## Gradient descent

Start with any parameter values, compute the gradient of the loss, and move each parameter a small step in
the opposite direction: `p = p - lr * grad`. Repeat. Near a minimum the slope flattens, so the steps shrink on
their own. The learning rate `lr` sets the step size: too small and training crawls, too large and each step
overshoots so the loss grows instead of shrinking.

## Fitting a line

For a line, the loss is the mean squared error between predictions `w*x + b` and targets. Its gradients are
`2 * mean(err * x)` for w and `2 * mean(err)` for b, where err is prediction minus target. A straight line has
a closed-form answer, so here you can compare gradient descent with `np.polyfit`. Most models have no closed
form, which is why gradient descent matters.
