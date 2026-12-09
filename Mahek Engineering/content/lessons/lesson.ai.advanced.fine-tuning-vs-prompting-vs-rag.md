---
id: lesson.ai.advanced.fine-tuning-vs-prompting-vs-rag
title: Fine-tuning, prompting or RAG - datasets, evals and distillation
type: text
track: ai-engineering
topics: [LLMOps, AI evaluations, Prompt engineering, RAG]
est_min: 60
objectives:
  - Choose between better prompting, RAG and fine-tuning from what is actually wrong (missing knowledge, wrong behaviour, or cost and latency).
  - Build a fine-tuning dataset from logs - validate labels, redact personal data, remove duplicates and split without leakage - and write it as chat JSONL.
  - Evaluate before and after on a held-out, human-labelled set, per label, and read small-set results with care.
  - Explain distillation (a large teacher labels data, a small student learns from it) and its main failure, inherited teacher mistakes.
prerequisites: [lesson.ai.evals.eval-sets-and-graders, lesson.ai.prompting.templates-and-testing, lesson.ai.rag.grounded-answers]
real_world: >
  Teams often reach for fine-tuning when the real problem is missing knowledge (which RAG fixes) or a vague
  prompt (which an afternoon of prompt work fixes). Fine-tuning pays off for narrow, high-volume tasks where
  a smaller, cheaper, faster model must behave like a larger one, such as routing tickets, extracting fields
  or keeping a strict format. Whichever you pick, the dataset and the held-out eval decide whether it
  worked, and most failed projects fail there: duplicated rows, leaked eval data or personal data in the
  training file.
visual: |
  What is wrong?
   ├─ the model lacks facts that change or must be cited ──────────► RAG
   ├─ the model has the facts but ignores format/rules ────────────► better prompt + examples
   │                                   still wrong after that? ───► fine-tune on behaviour
   └─ quality is fine but too slow or costly at volume ────────────► distil: big teacher ─► small student

  logs ─► valid labels ─► redact PII ─► dedupe ─► hash split ─► train.jsonl │ eval set (human labels)
                                                                     │               │
                                                       teacher labels train ─► student ─► compare on eval
visual_alt: >
  A decision tree. If the model lacks facts that change or must be cited, use RAG. If it has the facts but
  ignores format or rules, improve the prompt and examples, and fine-tune on behaviour only if that still
  fails. If quality is fine but cost or latency is too high at volume, distil a big teacher into a small
  student. Below, a data pipeline: logs are filtered to valid labels, personal data is redacted, duplicates
  are removed, rows are split by hash into a training JSONL file and a human-labelled eval set; the teacher
  labels the training inputs, a student learns from them, and both are compared on the eval set.
visual_caption: Pick the fix for the actual failure, then let a held-out eval decide whether it worked.
references:
  - {resource: hf-llm-course, role: primary, note: "Its fine-tuning chapters show what training a model on a dataset involves, and why data quality dominates."}
  - {resource: fsdl-2022, role: secondary, note: "Full Stack Deep Learning covers data management and evaluation for models in production."}
  - {resource: yt-campusx-llm-evaluation, role: deep, note: "Hindi series on evaluating LLM applications, useful for designing the before-and-after comparison."}
walkthrough: |
  # prep.py    standard library only: python prep.py
  import hashlib
  import json
  import random
  import re
  from collections import Counter

  LABELS = ["account", "billing", "bug", "other"]
  SYSTEM = "Route the support ticket. Reply with one word: account, billing, bug or other."

  # A stand-in for exported production tickets with a human-checked label.
  TEMPLATES = {
      "billing": ["I was charged twice for the {plan} plan", "please refund my {plan} invoice",
                  "my card was declined when I tried to pay", "why is this month's invoice higher",
                  "the payment page shows an error when I pay for {plan}", "cancel my {plan} subscription"],
      "bug": ["the {page} page crashes when I click save", "error 500 when I upload a {file}",
              "the app freezes on the {page} page", "export to {file} gives an empty file",
              "search on the {page} page returns nothing"],
      "account": ["I cannot log in to my account", "please reset my password",
                  "change the email address on my account", "delete my account and my data",
                  "I did not get the login code by email"],
      "other": ["do you have an office in {city}", "are you hiring engineers in {city}",
                "can I suggest a feature for the {page} page", "is there a student discount"],
  }
  FILL = {"plan": ["Pro", "Team", "Starter"], "page": ["reports", "settings", "dashboard"],
          "file": ["CSV", "PDF", "photo"], "city": ["Pune", "Leeds", "Austin"]}
  OPENERS = ["", "Hi, ", "Urgent: ", "Hello team, "]


  def fake_export(n: int, seed: int = 7) -> list[dict]:
      rnd = random.Random(seed)
      rows = []
      for i in range(n):
          label = rnd.choice(LABELS)
          text = rnd.choice(TEMPLATES[label]).format(**{k: rnd.choice(v) for k, v in FILL.items()})
          if rnd.random() < 0.3:
              text += f". Reply to user{i}@example.com"              # personal data in the raw log
          rows.append({"text": rnd.choice(OPENERS) + text, "label": label})
      rows.append({"text": "the reports page crashes", "label": "urgent"})   # a label outside the set
      return rows


  EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")


  def clean(rows: list[dict]) -> tuple[list[dict], Counter]:
      report: Counter = Counter()
      seen, out = set(), []
      for r in rows:
          if r["label"] not in LABELS:
              report["bad label"] += 1
              continue
          text = EMAIL.sub("<email>", r["text"]).strip()            # redact before anything is stored
          key = re.sub(r"[^a-z0-9<> ]", "", text.lower())
          key = re.sub(r"^(hi|urgent|hello team) ", "", key)        # same ticket, different greeting
          if key in seen:
              report["duplicate"] += 1
              continue
          seen.add(key)
          out.append({"text": text, "label": r["label"], "key": key})
      return out, report


  def split(rows: list[dict], eval_share: float = 0.25) -> tuple[list[dict], list[dict]]:
      """Split by a hash of the normalised text: stable across runs, and a duplicate can never
      land on both sides, so the eval set never leaks into training."""
      train, test = [], []
      for r in rows:
          h = int(hashlib.sha256(r["key"].encode()).hexdigest(), 16) % 100
          (test if h < eval_share * 100 else train).append(r)
      return train, test


  def to_chat_jsonl(rows: list[dict]) -> str:
      """The messages shape most fine-tuning services accept; check your provider's exact format."""
      return "\n".join(json.dumps({"messages": [
          {"role": "system", "content": SYSTEM},
          {"role": "user", "content": r["text"]},
          {"role": "assistant", "content": r["label"]},
      ]}) for r in rows)


  if __name__ == "__main__":
      raw = fake_export(600)
      rows, report = clean(raw)
      train, test = split(rows)
      print("raw", len(raw), "| kept", len(rows), "| dropped", dict(report))
      overlap = {r["key"] for r in train} & {r["key"] for r in test}
      print("train", len(train), "| eval", len(test), "| overlap", len(overlap))
      print("train labels", dict(sorted(Counter(r["label"] for r in train).items())))
      print("emails left:", sum(bool(EMAIL.search(r["text"])) for r in rows))
      first = json.loads(to_chat_jsonl(train[:1]))
      for m in first["messages"]:
          print(f"  {m['role']:9} {m['content']}")

  # raw 601 | kept 87 | dropped {'duplicate': 513, 'bad label': 1}
  # train 63 | eval 24 | overlap 0
  # train labels {'account': 5, 'billing': 20, 'bug': 23, 'other': 15}
  # emails left: 0
  #   system    Route the support ticket. Reply with one word: account, billing, bug or other.
  #   user      error 500 when I upload a CSV
  #   assistant bug


  # distill.py    standard library only: python distill.py    (uses prep.py)
  import math
  import re
  from collections import Counter, defaultdict

  from prep import LABELS, clean, fake_export, split


  def teacher(text: str) -> str:
      """Stands in for the large prompted model. Real teacher labels come from model calls that you
      save once; these rules are deterministic so the lesson's numbers are reproducible."""
      t = text.lower()
      if re.search(r"crash|error|freez|empty|returns nothing", t):
          return "bug"
      if re.search(r"charged|refund|invoice|card|pay|subscription|discount", t):
          return "billing"
      if re.search(r"log ?in|password|account", t):
          return "account"
      return "other"


  def feats(text: str) -> list[str]:
      w = re.findall(r"[a-z0-9<>]+", text.lower())
      return w + [a + "_" + b for a, b in zip(w, w[1:])]           # words and word pairs


  class NaiveBayes:
      """The small, cheap 'student'. In real life: a small model fine-tuned on the same JSONL."""

      def fit(self, texts: list[str], labels: list[str]) -> "NaiveBayes":
          self.prior = Counter(labels)
          self.counts: dict[str, Counter] = defaultdict(Counter)
          for x, y in zip(texts, labels):
              self.counts[y].update(feats(x))
          self.vocab = {f for c in self.counts.values() for f in c}
          return self

      def __call__(self, text: str) -> str:
          n = sum(self.prior.values())

          def score(y: str) -> float:
              total = sum(self.counts[y].values()) + len(self.vocab)
              return math.log(self.prior[y] / n) + sum(
                  math.log((self.counts[y][f] + 1) / total) for f in feats(text) if f in self.vocab)
          return max(self.prior, key=score)


  def evaluate(model, rows: list[dict]) -> dict:
      wrong = [(r["text"], r["label"], p) for r in rows if (p := model(r["text"])) != r["label"]]
      per = {y: round(sum(1 for r in rows if r["label"] == y and model(r["text"]) == y)
                      / max(1, sum(1 for r in rows if r["label"] == y)), 2) for y in LABELS}
      return {"accuracy": round(1 - len(wrong) / len(rows), 3), "recall_per_label": per, "wrong": wrong}


  if __name__ == "__main__":
      rows, _ = clean(fake_export(600))
      train, test = split(rows)
      x = [r["text"] for r in train]

      # Distillation: the teacher labels the training inputs; human labels are not used for training.
      student = NaiveBayes().fit(x, [teacher(t) for t in x])
      # Comparison: the same student trained on human labels (what a fine-tune on gold data gives).
      gold_student = NaiveBayes().fit(x, [r["label"] for r in train])

      for name, m in [("teacher (big model stand-in)", teacher), ("student on teacher labels", student),
                      ("student on human labels", gold_student)]:
          r = evaluate(m, test)
          print(f"{name:30} acc={r['accuracy']}  {r['recall_per_label']}")
      agree = sum(student(r["text"]) == teacher(r["text"]) for r in test) / len(test)
      print("student agrees with teacher on", round(agree, 3), "of the eval set")
      for text, gold, got in evaluate(teacher, test)["wrong"]:
          print(f"teacher wrong: {text!r} is {gold}, teacher said {got}")

  # teacher (big model stand-in)   acc=0.917  {'account': 1.0, 'billing': 0.86, 'bug': 1.0, 'other': 0.8}
  # student on teacher labels      acc=0.875  {'account': 0.8, 'billing': 0.86, 'bug': 1.0, 'other': 0.8}
  # student on human labels        acc=0.958  {'account': 0.8, 'billing': 1.0, 'bug': 1.0, 'other': 1.0}
  # student agrees with teacher on 0.958 of the eval set
  # teacher wrong: 'is there a student discount. Reply to <email>' is other, teacher said billing
  # teacher wrong: 'Hi, the payment page shows an error when I pay for Team' is billing, teacher said bug
guided_exercise: >
  Run `python prep.py` and `python distill.py`. Then look for the problems the numbers hide. (1) Both
  students miss "Hi, I cannot log in to my account. Reply to <email>". Call the human-label student on the
  same text without the last sentence: it now says account. Count the training rows that contain `<email>`
  per label (bug 14, billing 11, other 7, account 3): the student learned that the redaction placeholder
  means "not account", a spurious feature from only 5 account rows. (2) Replace `clean` and `split` with a
  naive version: keep every valid row without removing duplicates, shuffle with `random.Random(0)` and use the
  first quarter as the eval set. The human-label student now scores 1.0, because most eval rows also appear
  in training. Write down why a perfect score made you suspicious, not happy.
independent_exercise: >
  Make the pipeline something you could hand to a fine-tuning job. (a) Add a near-duplicate check: flag eval
  rows whose word set overlaps a training row by 80 percent or more, and report how many there are (the
  template data has many, so expect a large number). (b) Strip the `<email>` sentence from the text the
  student sees, retrain, and report accuracy per label before and after. (c) Write `decide(teacher_acc,
  student_acc, eval_size)` that refuses to recommend the student when the gap is smaller than the
  difference one eval item makes, and test it with pytest.
quiz:
  - id: q.aieadv.9
    stem: "A support bot answers questions about this week's price list wrongly. The price list changes every Monday. What fits best?"
    options: ["Fine-tune every Monday", "A longer system prompt with last month's prices", "RAG over the current price list, with citations", "Distil into a smaller model"]
    answer: 2
    explanation: "Facts that change and must be traceable belong in retrieval. Fine-tuning bakes in a snapshot that is stale next week."
  - id: q.aieadv.10
    stem: "Why does `split` assign rows by a hash of the normalised text instead of shuffling at random?"
    options: ["Copies of the same ticket always land on the same side, so the eval set cannot contain training rows, and the split is stable across runs", "Hashing is faster than shuffling", "Random splits are not allowed for fine-tuning", "It balances the labels"]
    answer: 0
    explanation: "A random split of duplicated logs puts copies on both sides, and the eval then measures memory, not skill."
  - id: q.aieadv.11
    stem: "The student trained on teacher labels scores 0.875 and agrees with the teacher on 0.958 of the eval set. What does the gap between the student and the teacher's own 0.917 mostly show?"
    options: ["The student is broken", "Distillation always beats the teacher", "The eval set is too large", "A student learns the teacher's labels, including its mistakes, so it is capped near the teacher and loses a little more"]
    answer: 3
    explanation: "The student copied both teacher mistakes and made one of its own. Better teacher labels, or human review of them, raise the ceiling."
  - id: q.aieadv.12
    stem: "On a 24-item eval set, model B scores 0.958 and model A 0.917. How should you read this?"
    options: ["B is clearly better", "The gap is one item; collect more eval data before deciding", "A is better because it is cheaper", "Accuracy cannot compare two models"]
    answer: 1
    explanation: "With 24 items, each item is about 4 points. One item is within noise; grow the set or look at per-label and per-error results."
assignment: >
  Pick one narrow task in your own project (routing, tagging or field extraction). Write a one-page decision
  note: what is failing, which of prompting, RAG or fine-tuning fits and why. Then build the dataset with this
  lesson's pipeline (at least 200 distinct rows, a human-labelled eval set of at least 50), run the prompted
  model and one cheaper alternative on it, and report accuracy per label, cost per 1,000 requests from your
  provider's published prices, and latency, with your recommendation.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Choose the fix for the failure

Prompting is the cheapest change and is always first: clear instructions, a few examples and structured
output fix most behaviour problems. RAG fixes missing or changing knowledge, and gives citations.
Fine-tuning changes behaviour, not knowledge: it helps when a strict format, tone or narrow classification
must hold at high volume, or when a smaller model must match a larger one to cut cost and latency. It needs
data, a training run per change, and a new evaluation every time the base model changes, so it is the most
expensive to keep.

## The dataset is the product

Start from real inputs with labels a person checked. Drop rows with invalid labels, redact personal data
before anything is written to disk, remove duplicates (logs are full of them: 601 rows became 87 here), and
split by a stable hash so copies cannot cross into the eval set. Near duplicates can still leak, so check
for them too. Write the training file in the chat format your provider documents, with the same system
prompt you will use in production.

## Evaluate before and after, then distil

Score the current prompted model on the held-out human-labelled set first; that is the bar. Distillation
asks the large model (the teacher) to label many inputs once, then trains a small student on those labels.
The student is cheaper per call, but it inherits the teacher's mistakes and adds its own, and on a small eval
set a difference of one item is noise. Report accuracy per label and look at every error before you switch.
Here the student is a tiny local classifier standing in for a fine-tuned small model; the comparison works
the same way with real models.
