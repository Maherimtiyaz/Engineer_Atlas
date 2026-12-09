---
id: lesson.pai.guardrail-checks
title: Input and output guardrails with tests
type: text
track: ai-engineering
topics: [Guardrails]
est_min: 50
objectives:
  - Check input before any model call - empty, too long or off-topic - and refuse with a fixed message.
  - Redact personal data such as emails, phone numbers and card numbers, and know where simple patterns fail.
  - Validate model output against a Pydantic schema and business rules, and fall back to a safe reply when it fails.
  - Test every guardrail with pytest, including the inputs it must let through.
prerequisites: [lesson.ai.prompting.structured-output-with-pydantic]
real_world: >
  A model will sometimes return broken JSON, mention an order that belongs to someone else, or promise
  something the business never offered. Users will paste card numbers and ask questions the feature was never
  meant to answer. Guardrails are the ordinary code around the model call that catches these cases, and
  because they are ordinary code they can be tested like any other function.
visual: |
  user text ──► INPUT CHECKS ───────────────► model ──► OUTPUT CHECKS ─────────────────► reply
                empty / too long → message              valid JSON + schema (Pydantic)
                off-topic → refusal                     order id belongs to this user
                redact email, phone, card               no forbidden promises
                                                        redact PII again
                                                        any failure → safe fallback + needs_human
visual_alt: >
  User text first goes through input checks: empty or too-long text gets a message, off-topic text gets a
  refusal, and emails, phone numbers and card numbers are redacted. Then the model is called. Its reply goes
  through output checks: it must be valid JSON matching the schema, any order id must belong to this user, it
  must not contain forbidden promises, and personal data is redacted again. Any failed check replaces the
  reply with a safe fallback marked as needing a person.
visual_caption: Checks on both sides of the model call; a failed output check never reaches the user.
references:
  - {resource: owasp-llm-top-10, role: primary, note: "Read the risks about leaking sensitive information and about trusting model output without checking it."}
  - {resource: owasp-cheat-sheets, role: secondary, note: "The Input Validation cheat sheet explains allow-lists versus block-lists, which applies to topic filters too."}
  - {resource: pytest-docs, role: secondary, note: "Read about parametrize, used here to run one test over many inputs."}
walkthrough: |
  # guards.py    pip install pydantic
  import re

  from pydantic import BaseModel, Field, ValidationError

  MAX_INPUT_CHARS = 2000
  EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
  PHONE = re.compile(r"\+\d[\d -]{8,}\d|\b\d{10}\b")      # +country code, or 10 digits
  CARD = re.compile(r"\b\d(?:[ -]?\d){12,18}\b")
  OFF_TOPIC = {"medical": ["diagnose", "dosage", "symptom"], "legal": ["lawsuit", "sue ", "lawyer"]}
  FORBIDDEN_PROMISES = ["guaranteed refund", "we will definitely"]
  REFUSAL = "Sorry, I can only help with orders, deliveries and refunds."
  FALLBACK = "Sorry, I could not produce a safe answer. A person from support will reply."


  def luhn_ok(digits: str) -> bool:
      """The checksum every real card number passes; it avoids redacting order numbers."""
      total, double = 0, False
      for d in reversed(digits):
          n = int(d) * (2 if double else 1)
          total += n - 9 if n > 9 else n
          double = not double
      return total % 10 == 0


  def redact(text: str) -> str:
      def card(m: re.Match) -> str:
          digits = re.sub(r"\D", "", m.group())
          return "[CARD]" if luhn_ok(digits) else m.group()
      text = CARD.sub(card, text)                  # cards first, so the phone pattern cannot eat them
      text = EMAIL.sub("[EMAIL]", text)
      return PHONE.sub("[PHONE]", text)


  def check_input(text: str) -> tuple[bool, str]:
      """Return (allowed, text to send to the model) or (False, message for the user)."""
      if not text.strip():
          return False, "Please type a question."
      if len(text) > MAX_INPUT_CHARS:
          return False, f"Please keep your message under {MAX_INPUT_CHARS} characters."
      lowered = text.lower()
      for topic, words in OFF_TOPIC.items():
          if any(w in lowered for w in words):
              return False, REFUSAL
      return True, redact(text)


  class Reply(BaseModel):                          # the shape the model was told to return
      answer: str = Field(min_length=1, max_length=600)
      order_id: str | None = Field(default=None, pattern=r"^ORD-\d{6}$")
      needs_human: bool = False


  def check_output(raw: str, user_orders: set[str]) -> Reply:
      """Validate the model's JSON reply; return a safe fallback instead of a bad answer."""
      try:
          reply = Reply.model_validate_json(raw)
      except ValidationError:
          return Reply(answer=FALLBACK, needs_human=True)
      if reply.order_id and reply.order_id not in user_orders:     # not this user's order
          return Reply(answer=FALLBACK, needs_human=True)
      if any(p in reply.answer.lower() for p in FORBIDDEN_PROMISES):
          return Reply(answer=FALLBACK, needs_human=True)
      return reply.model_copy(update={"answer": redact(reply.answer)})   # no PII leaves either


  # test_guards.py    pytest -q
  import pytest

  from guards import FALLBACK, REFUSAL, check_input, check_output, redact


  @pytest.mark.parametrize("text, expected", [
      ("mail me at ana.k@example.com", "mail me at [EMAIL]"),
      ("call +91 98765 43210 today", "call [PHONE] today"),
      ("card 4111 1111 1111 1111 was charged", "card [CARD] was charged"),
      ("order 1234567890123 is late", "order 1234567890123 is late"),   # fails Luhn: not a card
  ])
  def test_redact(text, expected):
      assert redact(text) == expected


  def test_off_topic_is_refused_before_any_model_call():
      assert check_input("What dosage of ibuprofen should I take?") == (False, REFUSAL)


  def test_long_and_empty_input_are_rejected():
      assert check_input("x" * 2001)[0] is False
      assert check_input("   ")[0] is False


  ORDERS = {"ORD-100200"}


  @pytest.mark.parametrize("raw", [
      "Sure! Your order is on its way.",                                   # not JSON
      '{"answer": "It ships Monday", "order_id": "ORD-999999"}',          # someone else's order
      '{"answer": "You have a guaranteed refund.", "order_id": "ORD-100200"}',
      '{"answer": "", "order_id": "ORD-100200"}',                          # breaks the schema
  ])
  def test_bad_outputs_become_the_fallback(raw):
      reply = check_output(raw, ORDERS)
      assert reply.answer == FALLBACK and reply.needs_human


  def test_good_output_passes_with_pii_redacted():
      raw = '{"answer": "We emailed ana.k@example.com; it ships Monday.", "order_id": "ORD-100200"}'
      reply = check_output(raw, ORDERS)
      assert reply.answer == "We emailed [EMAIL]; it ships Monday." and not reply.needs_human

  # $ pytest -q
  # ...........                                                              [100%]
  # 11 passed in 0.11s   (the time differs on every run)
guided_exercise: >
  Put both files in a folder, `pip install pydantic pytest`, and run `pytest -q`: 11 tests pass. Now try
  the guardrails on inputs the tests do not cover. `check_input("I have an issue with my order")` is refused,
  because "issue " contains "sue ": a keyword filter blocking a normal question. `redact("call me on 98765
  43210")` leaves the number alone, because the phone pattern only matches a leading + or ten digits written
  together. Add both as failing tests first, then fix the code (match whole words with `\b`, and accept a
  space inside a ten-digit number) until all tests pass, including the old ones.
independent_exercise: >
  Add a guardrail that rejects an output whose `answer` names a delivery date more than 30 days away, and a
  second one that limits each user to five refused inputs per hour before returning a different message.
  Write tests for both: the case that must be blocked, the case that must pass, and the edge exactly at the
  limit.
quiz:
  - id: q.paiguard.5
    stem: Why check input for off-topic requests before calling the model?
    options: ["The model cannot read those questions", "It saves a paid call and gives a fixed, predictable refusal instead of whatever the model might say", "It makes the model smarter", "Providers require it"]
    answer: 1
    explanation: A refusal from your code costs nothing and always says the same thing. The model's answer to an off-topic question is neither.
  - id: q.paiguard.6
    stem: 'The model returns `{"answer": "It ships Monday", "order_id": "ORD-999999"}`, but this user only owns ORD-100200. What should the output check do?'
    options: ["Send it, the JSON is valid", "Return the safe fallback and mark the reply as needing a person", "Change the id to ORD-100200", "Retry until the id matches"]
    answer: 1
    explanation: Valid JSON is not enough. A business rule says the reply may only mention the user's own orders, so the reply is replaced.
  - id: q.paiguard.7
    stem: Why does the card redaction check the Luhn checksum?
    options: ["To make redaction faster", "To tell real card numbers from other long numbers, such as order numbers, so those are not redacted", "Because cards are stored encrypted", "Luhn removes the card number"]
    answer: 1
    explanation: Every valid card number passes Luhn; most random long numbers do not. It cuts false positives without missing real cards.
  - id: q.paiguard.8
    stem: A keyword filter refuses "I have an issue with my order". What is the right response?
    options: ["Remove all guardrails", "Add the input as a test that must pass, then fix the filter, and keep the tests for inputs that must be blocked", "Ignore it, filters are never perfect", "Ask the model whether the input is allowed"]
    answer: 1
    explanation: False positives hurt real users. Tests for what must pass and what must be blocked let you fix one without breaking the other.
assignment: >
  Add input and output guardrails to the AI feature you built earlier: input length and topic checks, PII
  redaction, a Pydantic schema for the output, at least one business rule, and a safe fallback. Write at
  least ten pytest cases, half of them inputs that must be allowed.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Input guardrails

Check the cheapest things first and refuse early: empty input, input over a length limit, and topics the
feature does not handle. A refusal from your own code is free, fast and always worded the same way. Redact
personal data such as emails, phone numbers and card numbers before the text is sent to the model or
written to a log. Regular expressions catch the common formats, miss unusual ones, and sometimes match
things they should not, so treat them as a first layer and test them with real-looking text.

## Output guardrails

Never send the model's reply straight to the user. Parse it into a Pydantic model, so a broken or
incomplete reply raises a `ValidationError` instead of reaching your code. Then check business rules that a
schema cannot express: the order id belongs to this user, no promises the business does not make, no
personal data in the answer. When any check fails, return a fixed safe reply and mark the request for a
person, rather than guessing a fix.

## Testing guardrails

Each guardrail is a plain function, so test it with pytest like any other. For every rule write tests for
what it must block and for what it must allow; the second kind catches the filters that quietly refuse
normal users. When a guardrail gets something wrong in production, add that input as a test before you fix
the code. Guarding against deliberate attacks such as prompt injection needs more than this, and is covered
in AI security.
