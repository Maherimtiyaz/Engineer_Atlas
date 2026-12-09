---
id: lesson.mle.text-preprocessing-tfidf
title: Text preprocessing, bag-of-words and TF-IDF classification
type: text
track: ai-ml
topics: [NLP]
est_min: 45
objectives:
  - Clean and tokenise raw text into a list of tokens, and say which cleaning steps change meaning.
  - Turn documents into bag-of-words and TF-IDF vectors with scikit-learn and read the resulting matrix.
  - Train a text classifier as one Pipeline (TfidfVectorizer then LogisticRegression) and inspect which words drive each class.
prerequisites: [lesson.mle.pipelines-cv-leakage]
real_world: >
  Routing support tickets, flagging spam, tagging product reviews and filtering logs are still often done with
  TF-IDF and a linear model. It trains in seconds on a laptop, its decisions can be explained word by word, and
  it is the baseline any larger language model has to beat before it is worth its cost.
visual: |
  "Refund NOT received!!"  ──clean──►  ["refund", "not", "received"]   (tokens)
                                                  │
                                       vocabulary │ one column per word (or word pair)
                                                  ▼
                     refund  not  received  app  crashes ...
  bag-of-words  [      1      1      1       0      0    ... ]   counts
  TF-IDF        [    0.52   0.61   0.61     0      0    ... ]   counts x rarity, then length 1
                                                  │
                                                  ▼
                          LogisticRegression ──►  "billing" (p = 0.54)
visual_alt: >
  A raw message is cleaned into tokens. Each token gets one column in a vocabulary. Bag-of-words stores the
  count of each word; TF-IDF scales each count by how rare the word is across documents and normalises the row.
  The vector goes into logistic regression, which outputs a label and a probability. The TF-IDF numbers in the
  diagram are illustrative.
visual_caption: Text becomes tokens, tokens become a fixed-length vector, and a linear model classifies the vector.
references:
  - {resource: yt-campusx-nlp, role: primary, note: "Watch the videos on text preprocessing, bag of words and TF-IDF."}
  - {resource: sklearn-getting-started, role: supplementary, note: "Revision of fit, predict and pipelines in scikit-learn."}
walkthrough: |
  # pip install scikit-learn
  import re
  from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
  from sklearn.linear_model import LogisticRegression
  from sklearn.pipeline import make_pipeline

  def clean(text):
      text = text.lower()
      text = re.sub(r"https?://\S+", " ", text)      # drop links
      text = re.sub(r"[^a-z0-9' ]+", " ", text)      # keep letters, digits, apostrophes
      return text.split()                            # split on whitespace -> tokens

  print(clean("Refund NOT received!! See https://x.io/order/42"))

  docs = ["the app crashes on login", "refund my payment", "the app crashes again"]
  bow = CountVectorizer()
  X = bow.fit_transform(docs)                        # sparse matrix: one row per doc
  print(bow.get_feature_names_out())
  print(X.toarray())

  tfidf = TfidfVectorizer()
  T = tfidf.fit_transform(docs)
  row0 = T.toarray()[0]
  print({w: round(float(v), 2) for w, v in zip(tfidf.get_feature_names_out(), row0) if v})

  texts = [
      "I was charged twice this month", "please refund my last payment",
      "my card was declined at checkout", "why is my invoice higher than usual",
      "cancel my subscription and refund me", "the payment page shows the wrong price",
      "the app crashes when I open settings", "login fails with an error message",
      "the page is blank after the update", "I cannot reset my password",
      "upload gets stuck at ninety percent", "the app is very slow on my phone",
  ]
  labels = ["billing"] * 6 + ["technical"] * 6

  model = make_pipeline(TfidfVectorizer(ngram_range=(1, 2)), LogisticRegression())
  model.fit(texts, labels)                           # the vectoriser learns its vocabulary here only

  new = ["refund the double charge please", "the app crashes after login", "hello there"]
  for text, label, p in zip(new, model.predict(new), model.predict_proba(new)):
      print(f"{label:9s} {p.max():.2f}  {text}")

  vec, clf = model[0], model[1]
  words = vec.get_feature_names_out()
  order = clf.coef_[0].argsort()                     # negative weights -> first class, "billing"
  print("billing  :", list(words[order[:5]]))
  print("technical:", list(words[order[-5:]]))

  # Output:
  # ['refund', 'not', 'received', 'see']
  # ['again' 'app' 'crashes' 'login' 'my' 'on' 'payment' 'refund' 'the']
  # [[0 1 1 1 0 1 0 0 1]
  #  [0 0 0 0 1 0 1 1 0]
  #  [1 1 1 0 0 0 0 0 1]]
  # {'app': 0.39, 'crashes': 0.39, 'login': 0.52, 'on': 0.52, 'the': 0.39}
  # billing   0.54  refund the double charge please
  # technical 0.59  the app crashes after login
  # technical 0.50  hello there
  # billing  : ['refund', 'was', 'payment', 'last', 'please refund']
  # technical: ['cannot', 'reset my', 'password', 'app', 'the app']
guided_exercise: >
  Run the script. In the TF-IDF row for "the app crashes on login", "login" and "on" score higher than "app"
  and "crashes" because they appear in only one of the three documents. Now pass `stop_words="english"` to the
  pipeline's TfidfVectorizer and print the top words again: words such as "the" and "was" disappear. Then try
  `clean("I did NOT like it")` with a stop-word list that removes "not", and explain why removing negations
  can break a sentiment classifier. Finally note that "hello there" was still labelled with 0.50 confidence:
  the model must choose one of the classes it knows.
independent_exercise: >
  Add a third class, "account" (password resets, email changes, deleting an account), with at least five
  examples per class. Hold out a quarter of the data with `train_test_split(stratify=labels)`, fit the pipeline
  on the training part only, and print `classification_report` for the held-out part. Then compare
  `CountVectorizer` and `TfidfVectorizer` inside the same pipeline using `cross_val_score` with cv=3, and write
  two sentences on why scores from a dataset this small are noisy.
quiz:
  - id: q.mlenlp.1
    stem: Why is the vectoriser placed inside the Pipeline instead of being fitted on all the text first?
    options: ["Pipelines run faster", "So its vocabulary and IDF weights are learned from the training data only, with no leakage from test data", "TfidfVectorizer cannot be used on its own", "LogisticRegression requires it"]
    answer: 1
    explanation: The vocabulary and document frequencies are learned statistics. Fitting them on test text leaks information, exactly like scaling before a split.
  - id: q.mlenlp.2
    stem: A word appears in every training document. What does TF-IDF do with it?
    options: ["Gives it the highest weight", "Gives it a low weight, because a word that is everywhere does not help tell documents apart", "Removes the document", "Counts it twice"]
    answer: 1
    explanation: The IDF part shrinks with how many documents contain the word, so very common words count for little.
  - id: q.mlenlp.3
    stem: Which is a real limitation of bag-of-words?
    options: ["It cannot handle more than 100 words", "It ignores word order, so 'dog bites man' and 'man bites dog' get the same vector", "It only works for English", "It needs a GPU"]
    answer: 1
    explanation: Counts ignore order. Word pairs (ngram_range=(1, 2)) recover a little of it; Transformers model it directly.
  - id: q.mlenlp.4
    stem: The classifier labels "hello there" as technical with probability 0.50. What does that tell you?
    options: ["The message is technical", "The model has no 'other' class and no relevant words, so it is guessing", "TF-IDF is broken", "The probability is always 0.50"]
    answer: 1
    explanation: A classifier always picks one of its known classes. Add an 'other' class or a confidence threshold for inputs it was not built for.
assignment: >
  Build a small text classifier for a task you care about (for example, sorting your notes or emails into three
  folders). Collect at least 60 labelled examples in a CSV, train a TF-IDF plus logistic regression pipeline,
  report held-out accuracy and a confusion matrix, list the five strongest words for each class, and show three
  messages it gets wrong with a reason for each.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## From text to tokens

A model needs numbers, so text is first cut into tokens. The simplest tokeniser lowercases, removes
punctuation and links, and splits on spaces. Every cleaning step is a choice: lowercasing merges "Apple" the
company with "apple" the fruit, and removing stop words can delete "not". Keep cleaning small and check its
effect on the score, rather than applying every step you have heard of.

## Bag-of-words and TF-IDF

`CountVectorizer` learns a vocabulary (one column per word) and turns each document into a row of counts.
Most entries are zero, so scikit-learn stores the result as a sparse matrix. `TfidfVectorizer` multiplies each
count by the word's inverse document frequency, so words found in many documents weigh less, and then scales
each row to length 1 so long documents do not dominate. `ngram_range=(1, 2)` adds word pairs such as
"reset my", which recovers a little word order.

## A classifier you can explain

TF-IDF features with logistic regression are a strong, fast baseline. Because the model is linear, each word
has one weight per class, and sorting the weights shows which words push a message towards each label. Put
the vectoriser and the model in one Pipeline so the vocabulary is learned from training data only, and so
`model.predict(["raw text"])` works on plain strings.
