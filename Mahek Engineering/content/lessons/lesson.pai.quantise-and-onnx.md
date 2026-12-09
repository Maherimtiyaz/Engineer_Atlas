---
id: lesson.pai.quantise-and-onnx
title: "Model optimisation for inference: quantisation and ONNX"
type: text
track: ai-engineering
topics: [Model serving, Cost and latency]
est_min: 60
objectives:
  - Quantise a PyTorch model's linear layers to int8 with dynamic quantisation, on CPU.
  - Export a model to ONNX with a dynamic batch dimension and run it with onnxruntime.
  - Measure size, latency at more than one batch size, accuracy and agreement with the original before and after every change.
  - Decide when an optimisation is worth shipping, and recognise the cases where it makes things slower or quietly worse.
prerequisites: [lesson.pai.serve-model-fastapi, lesson.pai.batching-and-concurrency, lesson.pai.release-gates]
real_world: >
  Inference runs every time a user asks for something, so it usually costs far more over a model's life
  than training did. A model that is four times smaller loads faster, fits more copies on one machine and
  often answers faster on CPU. Teams get these wins from quantisation and from exporting to a dedicated
  runtime such as ONNX Runtime. They also get burned when a "faster" model is slower at their real batch
  size, or when it changes a few answers that nobody checked.
visual: |
  fp32.pt (PyTorch, float32)
     │
     ├── quantize_dynamic(nn.Linear → int8) ──► int8.pt      size ÷4, check latency + agreement
     │
     └── torch.onnx.export(dynamic batch) ────► fp32.onnx ──► onnxruntime   same answers, new runtime
                                                   │
                                                   └── quantize_dynamic ──► int8.onnx
  every arrow:  measure  size │ p50 at batch 1 and 256 │ accuracy │ agreement with fp32 │ max logit change
visual_alt: >
  A float32 PyTorch model is turned into three variants: a dynamically quantised int8 PyTorch model, an ONNX
  export run with onnxruntime, and a quantised int8 ONNX model. After every step the same five numbers are
  measured: file size, median latency at batch size 1 and 256, accuracy, agreement with the float32
  predictions and the largest change in any output logit.
visual_caption: Every optimisation is an experiment, so measure the same numbers before and after each one.
references:
  - {resource: fsdl-2022, role: primary, note: "The deployment lecture discusses model compression and serving trade-offs, including quantisation."}
  - {resource: yt-campusx-pytorch, role: secondary, note: "Revise how nn.Module, state_dict and eval mode work before changing a model for inference."}
walkthrough: |
  # pip install torch onnx onnxscript onnxruntime scikit-learn numpy
  # Tested with torch 2.15, onnx 1.23, onnxscript 0.7, onnxruntime 1.32 on Linux, CPU only.

  # common.py    data, model and timing shared by the scripts below
  import os
  import statistics
  import time

  import numpy as np
  from sklearn.datasets import load_digits
  from sklearn.model_selection import train_test_split
  from torch import nn


  def load_data():
      X, y = load_digits(return_X_y=True)          # 1,797 8x8 images, bundled with scikit-learn
      X = (X / 16.0).astype(np.float32)
      return train_test_split(X, y, test_size=0.3, random_state=0, stratify=y)


  def build_model() -> nn.Module:
      return nn.Sequential(nn.Linear(64, 1024), nn.ReLU(), nn.Linear(1024, 1024), nn.ReLU(),
                           nn.Linear(1024, 10))


  def median_ms(fn, runs: int = 200) -> float:
      for _ in range(20):                          # warm up: first calls allocate and are slow
          fn()
      times = []
      for _ in range(runs):
          t = time.perf_counter()
          fn()
          times.append((time.perf_counter() - t) * 1000)
      return statistics.median(times)


  def size_mb(path: str) -> float:
      return os.path.getsize(path) / 1e6


  # train.py    python train.py    trains the float32 model and saves fp32.pt
  import torch
  from torch import nn

  from common import build_model, load_data

  torch.manual_seed(0)
  X_tr, X_te, y_tr, y_te = load_data()
  X_tr, y_tr = torch.from_numpy(X_tr), torch.from_numpy(y_tr)
  model = build_model()
  opt = torch.optim.Adam(model.parameters(), lr=1e-3)
  for epoch in range(15):
      for i in range(0, len(X_tr), 64):
          opt.zero_grad()
          nn.functional.cross_entropy(model(X_tr[i:i + 64]), y_tr[i:i + 64]).backward()
          opt.step()
  torch.save(model.state_dict(), "fp32.pt")
  print("saved fp32.pt")


  # quantise_torch.py    python quantise_torch.py    PyTorch dynamic quantisation, before and after
  import warnings

  import torch
  from torch import nn

  from common import build_model, load_data, median_ms, size_mb

  warnings.filterwarnings("ignore", message=".*deprecated.*")    # see "The API is moving" below
  torch.set_num_threads(1)                         # one core: steadier numbers, like a small pod

  _, X_te, _, y_te = load_data()
  X_te, y_te = torch.from_numpy(X_te), torch.from_numpy(y_te)
  fp32 = build_model()
  fp32.load_state_dict(torch.load("fp32.pt", weights_only=True))   # tensors only, no pickled code
  fp32.eval()

  # Weights of every nn.Linear become int8; activations are quantised on the fly per batch.
  int8 = torch.ao.quantization.quantize_dynamic(fp32, {nn.Linear}, dtype=torch.qint8)
  torch.save(int8.state_dict(), "int8.pt")

  with torch.inference_mode():
      base_logits = fp32(X_te)
      for name, m, path in [("fp32", fp32, "fp32.pt"), ("int8", int8, "int8.pt")]:
          logits = m(X_te)
          pred = logits.argmax(dim=1)
          print(f"{name}  size {size_mb(path):.2f} MB"
                f"  batch1 {median_ms(lambda: m(X_te[:1])):.3f} ms"
                f"  batch256 {median_ms(lambda: m(X_te[:256])):.3f} ms"
                f"  accuracy {(pred == y_te).float().mean():.4f}"
                f"  agree {(pred == base_logits.argmax(dim=1)).float().mean():.4f}"
                f"  max|dlogit| {(logits - base_logits).abs().max():.4f}")


  # export_onnx.py    python export_onnx.py    export to ONNX, quantise, run with onnxruntime
  import numpy as np
  import onnxruntime as ort
  import torch
  from onnxruntime.quantization import QuantType, quantize_dynamic

  from common import build_model, load_data, median_ms, size_mb

  _, X_te, _, y_te = load_data()
  fp32 = build_model()
  fp32.load_state_dict(torch.load("fp32.pt", weights_only=True))   # tensors only, no pickled code
  fp32.eval()

  torch.onnx.export(fp32, (torch.from_numpy(X_te[:2]),), "fp32.onnx",
                    input_names=["x"], output_names=["logits"],
                    dynamic_shapes=({0: "batch"},),         # any batch size, not only 2
                    dynamo=True, external_data=False,     # one self-contained file
                    verbose=False)
  quantize_dynamic("fp32.onnx", "int8.onnx", weight_type=QuantType.QInt8)

  with torch.inference_mode():
      torch_logits = fp32(torch.from_numpy(X_te)).numpy()

  opts = ort.SessionOptions()
  opts.intra_op_num_threads = 1                    # same single core as the PyTorch run
  for path in ["fp32.onnx", "int8.onnx"]:
      sess = ort.InferenceSession(path, opts, providers=["CPUExecutionProvider"])
      run = lambda x: sess.run(["logits"], {"x": x})[0]
      logits = run(X_te)
      pred = logits.argmax(axis=1)
      print(f"{path:9s}  size {size_mb(path):.2f} MB"
            f"  batch1 {median_ms(lambda: run(X_te[:1])):.3f} ms"
            f"  batch256 {median_ms(lambda: run(X_te[:256])):.3f} ms"
            f"  accuracy {(pred == y_te).mean():.4f}"
            f"  agree {(pred == torch_logits.argmax(axis=1)).mean():.4f}"
            f"  max|dlogit| {np.abs(logits - torch_logits).max():.6f}")

  # $ python train.py && python quantise_torch.py && python export_onnx.py
  # (export_onnx.py also prints exporter progress and a "consider pre-processing" warning; omitted)
  # saved fp32.pt
  # fp32  size 4.51 MB  batch1 0.212 ms  batch256 4.388 ms  accuracy 0.9685  agree 1.0000  max|dlogit| 0.0000
  # int8  size 1.14 MB  batch1 0.081 ms  batch256 1.632 ms  accuracy 0.9704  agree 0.9981  max|dlogit| 0.0994
  # fp32.onnx  size 4.51 MB  batch1 0.169 ms  batch256 3.981 ms  accuracy 0.9685  agree 1.0000  max|dlogit| 0.000008
  # int8.onnx  size 1.14 MB  batch1 0.029 ms  batch256 0.928 ms  accuracy 0.9704  agree 0.9981  max|dlogit| 0.063295
  # Sizes, accuracy and agreement repeated exactly on every run; the millisecond numbers vary by machine
  # and from run to run (int8.onnx at batch 1 measured between 0.029 and 0.073 ms in our runs).
guided_exercise: >
  Run the three scripts. Size drops about four times (4.51 MB to 1.14 MB), because each weight goes from 4
  bytes to 1. Latency drops at both batch sizes on this model, and the ONNX fp32 model gives the same answers
  as PyTorch to within about 0.00001 per logit. Now look at the int8 rows: agreement is 0.9981, so one of 540
  test predictions changed, and accuracy went up by that one image. That rise is luck, not an improvement;
  agreement and the largest logit change are the numbers that tell you how much the model moved. Next, make
  the model tiny: in common.py change both 1024s to 32, then run train.py and quantise_torch.py again. In our
  runs the int8 model was then about three times slower than fp32 at both batch sizes (for example 0.064 ms
  against 0.022 ms at batch 1), because quantising activations and calling int8 kernels costs more than the
  tiny matrix multiplications save. Finally delete the `dynamic_shapes=` line, export again and run a batch
  of 256 through onnxruntime: it fails with INVALID_ARGUMENT, "Got 256 Expected 2", because the graph was
  fixed to the example's batch size.
independent_exercise: >
  Turn the measurements into a release check in the style of the release-gates lesson. Write
  `compare(candidate, baseline, X, y)` that returns size, p50 and p95 latency at batch sizes 1, 32 and 256,
  accuracy, agreement and accuracy per class (the digit is the slice). Make it exit non-zero if agreement is
  below 0.99, any class loses more than two points of accuracy, or p95 latency is not at least 20% better at
  the batch size your service really uses. Run it on the int8 PyTorch and int8 ONNX models, and on the tiny
  32-unit model, and write one sentence per candidate saying whether you would ship it.
quiz:
  - id: q.paiadv.1
    stem: What does `torch.ao.quantization.quantize_dynamic(model, {nn.Linear}, dtype=torch.qint8)` change?
    options: ["Every layer, including activations, is stored and run in int8 ahead of time", "The model is retrained with int8 gradients", "Linear-layer weights are stored as int8 ahead of time, and activations are quantised on the fly for each batch", "Only the file on disk is compressed; inference still runs in float32"]
    answer: 2
    explanation: Dynamic quantisation converts the weights once and quantises activations at run time, so it needs no calibration data. That run-time step is also its overhead.
  - id: q.paiadv.2
    stem: After dynamic quantisation, a model with two 32-unit hidden layers runs about three times slower than the float32 version. What is the most likely reason?
    options: ["The quantisation failed and the model is still float32", "The matrix multiplications are so small that quantising activations and calling int8 kernels costs more than it saves", "int8 is always slower than float32 on CPUs", "The model needs a GPU to quantise"]
    answer: 1
    explanation: Quantisation pays off when large matrix multiplications dominate the time. On tiny layers the fixed overhead wins, so measure at your real model size and batch size.
  - id: q.paiadv.3
    stem: The int8 model's test accuracy is 0.9704 against 0.9685 for float32, and agreement with float32 is 0.9981. What should you conclude?
    options: ["Quantisation improves accuracy, so ship it", "The two numbers contradict each other, so the measurement is broken", "Agreement does not matter once accuracy is higher", "One prediction changed and happened to become correct; treat the accuracy change as noise and judge the move by agreement, per-slice accuracy and the logit change"]
    answer: 3
    explanation: 0.9981 of 540 predictions is one changed answer. On another test set it could go the other way, so gate on how much the model moved, not on a lucky accuracy gain.
  - id: q.paiadv.4
    stem: 'Why does the export pass `dynamic_shapes=({0: "batch"},)`?'
    options: ["Without it the ONNX graph is fixed to the example input's batch size, and onnxruntime rejects any other batch size", "It makes the exported file smaller", "It is needed for quantisation to work", "It lets the model accept images of any size"]
    answer: 0
    explanation: The exporter traces the example input. Mark the batch dimension as dynamic, or a batch of 256 fails with an invalid-dimensions error.
assignment: >
  Take the model you serve from the serving lesson (or the digits model here), produce a quantised or ONNX
  version, and add the `compare` check from the independent exercise to CI so a model file only replaces the
  current one when it passes. Record the numbers for both versions in the model's manifest.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Quantisation and its trade-offs

Quantisation stores numbers with fewer bits. Dynamic quantisation in PyTorch converts the weights of chosen
layers (here every `nn.Linear`) to 8-bit integers once, and quantises each batch's activations on the fly,
so it needs no calibration data and works well for linear-heavy models such as MLPs, transformers and
recurrent networks on CPU. Static quantisation also fixes the activation scales from a calibration set and
can be faster, and quantisation-aware training recovers accuracy when post-training methods lose too much;
both cost more work. What you always pay is a small change in outputs. Measure agreement with the original
model and accuracy per slice, not only overall accuracy, because a change can cancel out on average while
one class gets worse.

## ONNX and ONNX Runtime

ONNX is a file format for a model's computation graph, independent of the framework that trained it.
`torch.onnx.export` traces the model with an example input; any dimension you do not mark as dynamic is
fixed to the example's size. ONNX Runtime then runs the graph with its own optimised kernels, without
PyTorch installed, which makes serving images smaller and lets you quantise again with
`onnxruntime.quantization`. Check the exported model against PyTorch on real inputs: here the largest
difference was about 0.00001 per logit. Models with custom operations or Python control flow can fail to
export or export differently, which is why the check belongs in CI.

## Measure like you will serve

Time with warm-up and medians, on the number of threads your server will have, at the batch sizes your
traffic really has; an optimisation that wins at batch 256 can lose at batch 1. Latency numbers vary by
machine and run, so compare models in the same run. The API is moving: in the tested PyTorch version,
`torch.ao.quantization` still works but prints deprecation warnings that point to the separate torchao
library, so pin your versions and re-run the comparison when you upgrade. The default PyPI build of PyTorch
for Linux also pulls in CUDA libraries; our scratch environment for this stage, with PyTorch, took about
5.5 GB of disk.
