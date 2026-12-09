---
id: lesson.mle.embeddings-attention
title: Word embeddings, scaled dot-product attention and the Transformer block
type: text
track: ai-ml
topics: [NLP, Transformers]
est_min: 55
objectives:
  - Explain a word embedding as a learned row in a table indexed by token id, and why it captures more than a count.
  - Implement scaled dot-product attention in NumPy, including the causal mask, and check its shapes and row sums.
  - Explain why scores are divided by the square root of the key size.
  - Describe the parts of a Transformer block (attention, feed-forward layer, residual connections, layer norm) and trace a tensor through one.
prerequisites: [lesson.mle.text-preprocessing-tfidf, lesson.mle.numpy-neural-net-backprop]
real_world: >
  Every modern language model, from search ranking models to chat assistants, is a stack of the same
  Transformer block, and attention is the step inside it that lets each token use information from the others.
  Engineers who can write attention in twenty lines of NumPy can read model code, reason about context length
  and memory cost, and debug shape errors instead of guessing.
visual: |
  tokens   "the"  "cat"  "sat"  "down"
  ids        0      1      2      3
             │ embedding lookup E[ids]
             ▼
  X  (4 tokens x d_model)
             │ Q = X Wq    K = X Wk    V = X Wv
             ▼
  scores = Q Kᵀ / √d_k       (4 x 4: each query against each key)
  mask the future (causal)   row i may only see columns 0..i
  weights = softmax(scores)  each row sums to 1
  output  = weights V        each token gets a weighted mix of value vectors

  Transformer block:  x ─► LayerNorm ─► attention ─► (+ x) ─► LayerNorm ─► feed-forward ─► (+) ─► out
visual_alt: >
  Four tokens are looked up in an embedding table to form a matrix X. X is multiplied by three learned matrices
  to give queries, keys and values. Each query is compared with every key, scores are scaled by the square root
  of the key size, future positions are masked, and a softmax turns each row into weights that sum to one. The
  output for each token is the weighted mix of value vectors. Below, a Transformer block applies layer norm,
  attention and a residual addition, then layer norm, a feed-forward layer and another residual addition.
visual_caption: Attention is three matrix multiplications and a softmax; a Transformer block wraps it with a feed-forward layer, residuals and layer norm.
references:
  - {resource: yt-campusx-100-days-dl, role: primary, note: "Watch the later videos on word embeddings, self-attention and the Transformer."}
  - {resource: hf-llm-course, role: supplementary, note: "Read the opening chapter on how Transformer models work."}
  - {resource: yt-3b1b-linear-algebra, role: optional, note: "Revision of matrix multiplication and dot products."}
walkthrough: |
  import numpy as np

  rng = np.random.default_rng(0)
  vocab = {"the": 0, "cat": 1, "sat": 2, "down": 3}
  d_model = 4

  # 1. Embedding: a lookup table with one learned row per token id.
  E = rng.normal(size=(len(vocab), d_model))
  ids = np.array([vocab[w] for w in "the cat sat down".split()])
  X = E[ids]                                   # (seq_len, d_model) = (4, 4)
  print("X shape:", X.shape)

  def softmax(z, axis=-1):
      z = z - z.max(axis=axis, keepdims=True)  # subtract the max so exp() cannot overflow
      e = np.exp(z)
      return e / e.sum(axis=axis, keepdims=True)

  def attention(Q, K, V, causal=False):
      d_k = K.shape[-1]
      scores = Q @ K.T / np.sqrt(d_k)          # (seq, seq): how well each query matches each key
      if causal:                               # a token may not look at tokens after it
          future = np.triu(np.ones_like(scores, dtype=bool), k=1)
          scores = np.where(future, -np.inf, scores)
      weights = softmax(scores)                # each row sums to 1
      return weights @ V, weights

  # 2. Learned projections turn each token vector into a query, a key and a value.
  Wq, Wk, Wv = (rng.normal(size=(d_model, d_model)) for _ in range(3))
  Q, K, V = X @ Wq, X @ Wk, X @ Wv

  out, w = attention(Q, K, V)
  print("output shape:", out.shape)
  print("row sums:", w.sum(axis=1).round(6))

  out_c, w_c = attention(Q, K, V, causal=True)
  np.set_printoptions(precision=2, suppress=True)
  print(w_c)

  # 3. Why divide by sqrt(d_k): dot products of random vectors grow with dimension.
  for d in (4, 64, 512):
      a, b = rng.normal(size=(2, 10_000, d))
      s = (a * b).sum(axis=1)
      print(d, "std raw:", round(s.std(), 1), " std scaled:", round((s / np.sqrt(d)).std(), 2))

  # 4. One Transformer block (pre-norm, single head, as in GPT-style models).
  def layer_norm(x, eps=1e-5):
      return (x - x.mean(axis=-1, keepdims=True)) / np.sqrt(x.var(axis=-1, keepdims=True) + eps)

  W1 = rng.normal(size=(d_model, 4 * d_model))  # feed-forward layer widens, then narrows
  W2 = rng.normal(size=(4 * d_model, d_model))

  def block(x):
      h = layer_norm(x)
      x = x + attention(h @ Wq, h @ Wk, h @ Wv, causal=True)[0]   # tokens exchange information
      h = layer_norm(x)
      return x + np.maximum(0, h @ W1) @ W2                        # each token processed alone

  print("block out:", block(X).shape, " two blocks:", block(block(X)).shape)

  # Output:
  # X shape: (4, 4)
  # output shape: (4, 4)
  # row sums: [1. 1. 1. 1.]
  # [[1.   0.   0.   0.  ]
  #  [1.   0.   0.   0.  ]
  #  [0.18 0.2  0.62 0.  ]
  #  [0.14 0.07 0.42 0.37]]
  # 4 std raw: 2.0  std scaled: 1.0
  # 64 std raw: 8.1  std scaled: 1.01
  # 512 std raw: 22.4  std scaled: 0.99
  # block out: (4, 4)  two blocks: (4, 4)
guided_exercise: >
  Run the script and read the causal weight matrix row by row. The first token can only attend to itself, so
  its row is [1, 0, 0, 0], and every entry above the diagonal is 0. The second row is also close to [1, 0, ...]
  here only because these weights are random: one score is far larger than the other. Now remove the division
  by `np.sqrt(d_k)` and set `d_model = 64`: print the rows again and see them collapse to almost one-hot,
  which is what makes gradients vanish in training. Finally swap two tokens in the input sentence and confirm
  that without a causal mask each token's output just moves with it: attention on its own has no idea of word
  order, which is why Transformers add position information to the embeddings.
independent_exercise: >
  Extend the code to multi-head attention: split d_model = 8 into 2 heads of size 4, run `attention` on each
  head separately, concatenate the outputs and multiply by an output matrix Wo of shape (8, 8). Assert that the
  final shape is (seq_len, 8) and that every head's weights still sum to 1 per row. Then add sinusoidal or
  learned position embeddings to X and show that swapping two tokens now changes the outputs.
quiz:
  - id: q.mlenlp.5
    stem: In `scores = Q @ K.T`, Q and K both have shape (10, 64). What is the shape of `scores`?
    options: ["(64, 64)", "(10, 10)", "(10, 64)", "(640,)"]
    answer: 1
    explanation: One score for every pair of positions, query against key. That is why attention cost grows with the square of the sequence length.
  - id: q.mlenlp.6
    stem: Why are the scores divided by the square root of the key size before the softmax?
    options: ["To make the computation faster", "Dot products grow with dimension; without scaling the softmax saturates to nearly one-hot and gradients become tiny", "To make the weights negative", "It is required for the causal mask"]
    answer: 1
    explanation: The walkthrough shows the spread of raw dot products growing with dimension while the scaled ones stay near 1.
  - id: q.mlenlp.7
    stem: What does the causal mask do in a text-generating model?
    options: ["Hides padding tokens only", "Stops each position attending to later positions, so the model cannot see the token it is meant to predict", "Removes rare words", "Doubles the context length"]
    answer: 1
    explanation: Scores above the diagonal are set to minus infinity, so their softmax weight is exactly 0.
  - id: q.mlenlp.8
    stem: What is the residual connection in `x = x + attention(...)` for?
    options: ["It stores the vocabulary", "It keeps the original signal and gives gradients a direct path through deep stacks of blocks", "It normalises the rows", "It masks the future"]
    answer: 1
    explanation: Each block adds a change to its input rather than replacing it, which is what lets dozens of blocks train together.
assignment: >
  Write `transformer.py` with `embed`, `attention`, `multi_head_attention`, `layer_norm` and `block` functions
  in NumPy, plus tests that check output shapes, that causal weights above the diagonal are zero, and that every
  weight row sums to 1. Add a short README explaining what each function does in one sentence.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Embeddings: tokens as learned vectors

TF-IDF gives every word its own column, so "refund" and "repayment" share nothing. An embedding instead maps
each token id to a dense vector of, say, 768 numbers stored in a table, and those numbers are learned during
training. Tokens used in similar contexts end up with similar vectors, so the model can generalise from one
word to its neighbours. In code the lookup is just indexing: `E[ids]`.

## Attention

Each token's vector is projected three ways. The query says what this token is looking for, the key says what
it offers, and the value is what it passes on. Comparing every query with every key gives a square score
matrix; dividing by the square root of the key size keeps the scores in a range where softmax still has a
useful slope; softmax turns each row into weights; and the weights mix the value vectors. A causal mask sets
future positions to minus infinity so a generating model only uses the past. Multi-head attention runs several
smaller attentions side by side so different heads can track different relationships.

## The Transformer block

A block applies attention (tokens share information) and then a feed-forward layer (each token is processed
on its own), each wrapped in layer norm and a residual addition. The output has the same shape as the input,
so blocks stack: small models use a handful, large ones use dozens. Attention ignores order, so position
information is added to the embeddings first. A final linear layer turns each token's vector into one score
(logit) per vocabulary entry, which the next lesson turns into generated text.
