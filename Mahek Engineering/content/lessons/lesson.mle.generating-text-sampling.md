---
id: lesson.mle.generating-text-sampling
title: Pre-trained Transformers and generating text token by token
type: text
track: ai-ml
topics: [Transformers, Generative AI]
est_min: 50
objectives:
  - Describe how a decoder-only language model generates text one token at a time from next-token logits.
  - Implement greedy decoding, temperature and top-k sampling in NumPy and predict how each changes the output.
  - Explain what a pre-trained model and its tokenizer are, and read the Hugging Face transformers calls that load one and generate text.
prerequisites: [lesson.mle.embeddings-attention, lesson.mle.pytorch-training-loop]
real_world: >
  Chat assistants, code completion and summarisers all run the same loop: predict a score for every possible
  next token, pick one, append it and repeat. Settings such as temperature and top-k decide whether the output
  is repeatable or varied, and knowing what they do is how engineers tune a feature, explain why two runs gave
  different answers, and make tests repeatable.
visual: |
  prompt tokens ──► model ──► logits (one score per vocabulary token)
       ▲                           │  ÷ temperature
       │                           ▼
       │                      keep top-k, softmax ──► probabilities
       │                           │
       │                           ▼  greedy: argmax     sampling: draw at random
       └────── append the new token ◄─┘
  repeat until max_new_tokens or an end-of-text token

  softmax([2, 1, 0.5, -1] / T)    T=0.5: [0.84 0.11 0.04 0.  ]   sharper
                                  T=1.0: [0.61 0.22 0.14 0.03]
                                  T=2.0: [0.43 0.26 0.21 0.1 ]   flatter
visual_alt: >
  The prompt goes into the model, which outputs one score per vocabulary token. The scores are divided by the
  temperature, filtered to the top k, and turned into probabilities. Greedy decoding takes the most likely token;
  sampling draws one at random. The chosen token is appended and the loop repeats. Below, the same four logits
  give sharper probabilities at temperature 0.5 and flatter ones at temperature 2.
visual_caption: Generation is a loop of predict, choose, append; temperature and top-k only change the choose step.
references:
  - {resource: hf-llm-course, role: primary, note: "Read the chapters on using pre-trained Transformers, tokenizers and pipelines."}
  - {resource: yt-campusx-100-days-dl, role: supplementary, note: "The Transformer and decoder videos explain the masked decoder in more depth."}
walkthrough: |
  import numpy as np

  def softmax(z):
      e = np.exp(z - z.max())
      return e / e.sum()

  # 1. Temperature reshapes the same logits.
  logits = np.array([2.0, 1.0, 0.5, -1.0])
  for T in (0.5, 1.0, 2.0):
      print(f"T={T}:", softmax(logits / T).round(2))

  # 2. A toy language model: bigram counts from a tiny corpus give next-token logits.
  corpus = ("the cat sat on the mat . the dog sat on the rug . "
            "the cat saw the dog . the dog saw the cat .").split()
  vocab = sorted(set(corpus))
  idx = {w: i for i, w in enumerate(vocab)}
  counts = np.ones((len(vocab), len(vocab)))           # add-one smoothing: nothing has zero chance
  for a, b in zip(corpus, corpus[1:]):
      counts[idx[a], idx[b]] += 1
  LOGITS = np.log(counts / counts.sum(axis=1, keepdims=True))

  def next_logits(tokens):                              # a real model would read all the tokens
      return LOGITS[idx[tokens[-1]]]

  def generate(prompt, n, temperature=1.0, top_k=None, seed=0):
      rng = np.random.default_rng(seed)
      tokens = prompt.split()
      for _ in range(n):                                # one token per step, fed back in
          z = next_logits(tokens)
          if temperature == 0:                          # greedy: always the most likely token
              tokens.append(vocab[int(z.argmax())])
              continue
          z = z / temperature
          if top_k is not None:                         # keep only the k best tokens
              z = np.where(z >= np.sort(z)[-top_k], z, -np.inf)
          tokens.append(vocab[rng.choice(len(vocab), p=softmax(z))])
      return " ".join(tokens)

  print("greedy   :", generate("the", 8, temperature=0))
  print("T=0.7 k=3:", generate("the", 8, temperature=0.7, top_k=3))
  print("T=1.0    :", generate("the", 8, temperature=1.0))
  print("T=3.0    :", generate("the", 8, temperature=3.0))
  print("same seed:", generate("the", 8, 1.0, seed=0) == generate("the", 8, 1.0, seed=0))

  # Output:
  # T=0.5: [0.84 0.11 0.04 0.  ]
  # T=1.0: [0.61 0.22 0.14 0.03]
  # T=2.0: [0.43 0.26 0.21 0.1 ]
  # greedy   : the cat . the cat . the cat .
  # T=0.7 k=3: the dog . . . the rug on the
  # T=1.0    : the mat cat . . the saw sat sat
  # T=3.0    : the rug dog . . saw the rug sat
  # same seed: True
guided_exercise: >
  Run the script. Greedy decoding loops on "the cat ." forever, because from each token it always takes the
  same most likely next token: this repetition is a known weakness of pure greedy decoding. At temperature 3
  the output is close to random words. Change the add-one smoothing from 1 to 0.01 and run again: the samples
  now follow the corpus much more closely, because unseen word pairs almost never get drawn. Then change the
  seed and confirm that the sampled lines change while the greedy line does not.
independent_exercise: >
  Add top-p (nucleus) sampling to `generate`: sort the probabilities, keep the smallest set whose total is at
  least p, renormalise and sample. Print five samples each for top_p of 0.5 and 0.95 with different seeds.
  Then train the toy model on a paragraph of your own text and measure how often the generated text repeats a
  four-word sequence under greedy decoding versus temperature 0.8.
quiz:
  - id: q.mlenlp.9
    stem: A model gives logits for the next token. What does dividing them by a temperature of 0.2 do before the softmax?
    options: ["Makes every token equally likely", "Makes the distribution sharper, so the top token is chosen almost every time", "Removes the top token", "Has no effect on the probabilities"]
    answer: 1
    explanation: Dividing by a small number stretches the gaps between logits, so softmax puts nearly all the mass on the largest one.
  - id: q.mlenlp.10
    stem: Why does greedy decoding give the same text on every run?
    options: ["It caches the answer", "It always takes the argmax, so there is no randomness to vary", "It uses a fixed seed internally", "It only works on short prompts"]
    answer: 1
    explanation: With no sampling step there is nothing random. Sampled output repeats only when the random seed is fixed.
  - id: q.mlenlp.11
    stem: What does top-k sampling with k = 3 do?
    options: ["Generates three tokens at once", "Sets every token outside the three highest-scoring ones to zero probability, then samples among those three", "Runs the model three times and averages", "Picks the third most likely token"]
    answer: 1
    explanation: It cuts off the long tail of unlikely tokens, which removes most of the nonsense that high temperatures produce.
  - id: q.mlenlp.12
    stem: How does a decoder-only model produce a 50-token reply?
    options: ["It predicts all 50 tokens in one forward pass", "It predicts one token, appends it to the input and repeats, about 50 times", "It retrieves the reply from a database", "It translates the prompt word by word"]
    answer: 1
    explanation: Generation is autoregressive. That is why longer replies take proportionally longer and why replies stream out token by token.
assignment: >
  Write `sampler.py` with `greedy`, `sample_temperature`, `sample_top_k` and `sample_top_p` functions that each
  take a logits array and a NumPy Generator and return a token id. Write pytest tests that check: greedy returns
  the argmax; temperature near 0 matches greedy; top-k never returns a token outside the top k over 1,000 draws;
  and the same seed gives the same draws.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Generation is a loop

A decoder-only Transformer (the GPT family) reads the tokens so far and outputs one logit per vocabulary entry
for the next position. Generating text means choosing one token from those logits, appending it and running
the model again, until it emits an end-of-text token or reaches a length limit. Greedy decoding takes the
highest logit and is repeatable but prone to loops. Sampling draws from the softmax probabilities; temperature
below 1 sharpens them and above 1 flattens them; top-k and top-p cut off unlikely tokens before the draw. Fix
the random seed when a test needs repeatable sampled output.

## Pre-trained models and tokenizers

Training a Transformer from scratch needs huge amounts of text and compute, so most work starts from a
pre-trained model: weights already trained to predict the next token on a large corpus, published with the
tokenizer that was used to train it. The tokenizer splits text into subword pieces and maps them to ids; a
model only works with its own tokenizer. In Hugging Face transformers the usual calls look like this (not run
here, because this lab's sandbox cannot download models, so no output is shown):

```python
from transformers import AutoTokenizer, AutoModelForCausalLM

tok = AutoTokenizer.from_pretrained("distilgpt2")            # downloads tokenizer files
model = AutoModelForCausalLM.from_pretrained("distilgpt2")   # downloads the weights
inputs = tok("The cat sat", return_tensors="pt")             # text -> token ids
out = model.generate(**inputs, max_new_tokens=20, do_sample=True,
                     temperature=0.7, top_k=50)
print(tok.decode(out[0], skip_special_tokens=True))          # ids -> text
```

## The same calls without a download

You can check the shapes and the `generate` arguments offline by building a tiny GPT-2 with random weights.
This was run with transformers 5.27 and PyTorch; random weights mean the generated ids are meaningless.

```python
import torch
from transformers import GPT2Config, GPT2LMHeadModel

torch.manual_seed(0)
config = GPT2Config(vocab_size=50, n_positions=32, n_embd=32, n_layer=2, n_head=2,
                    bos_token_id=0, eos_token_id=0)
model = GPT2LMHeadModel(config).eval()
prompt = torch.tensor([[1, 2, 3]])
with torch.no_grad():
    logits = model(prompt).logits
print(tuple(logits.shape))                   # (1, 3, 50): batch, positions, vocabulary
out = model.generate(prompt, do_sample=True, temperature=0.7, top_k=10,
                     max_new_tokens=5, pad_token_id=0)
print(tuple(out.shape))                      # (1, 8): the 3 prompt ids plus 5 new ones
```

`print(model.transformer.h[0])` shows one block: two LayerNorms, an attention layer and an MLP, the same
parts you wrote in NumPy in the previous lesson.
