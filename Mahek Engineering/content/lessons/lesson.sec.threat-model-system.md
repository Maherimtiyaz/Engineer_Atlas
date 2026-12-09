---
id: lesson.sec.threat-model-system
title: Threat modelling a whole system with STRIDE
type: text
track: backend
topics: [Web security, Backend architecture]
est_min: 60
objectives:
  - Draw a data-flow diagram of a whole system with external entities, processes, data stores, flows and trust boundaries.
  - Apply STRIDE per element to list threats systematically, and rank them by likelihood and impact.
  - Keep the threat model as code, where each decision names a control and the test that proves it, or an accepted risk with an owner and an end date.
  - Fail CI when a high risk has no decision, a control has no test, or an accepted risk has expired.
prerequisites: [lesson.sec.agent-audit-threat-model, lesson.sec.owasp-injection-access-control]
real_world: >
  A threat model written once in a document goes stale the week the next feature ships. Teams that keep
  one alive treat it like code: the diagram's elements are data, every threat gets a decision, every
  control points at a test, and a reviewer can see in the pull request that a new webhook or admin route
  added three threats nobody has decided about yet. The agent lesson gave you a one-page model for one
  component. This lesson does the same for a whole system, and connects it to the test suite.
visual: |
  untrusted zone    ┊ internet ┊             our network
  ┌──────────────┐  ┊          ┊  ┌──────────────┐        ┌──────────┐
  │ customer     │──┼─ HTTPS ──┼─►│ receipts API │───────►│ postgres │
  │ browser  (E) │  ┊  (flow)  ┊  │   (process)  │        │ (store)  │
  └──────────────┘  ┊          ┊  └──────┬───────┘        └──────────┘
  ┌──────────────┐  ┊          ┊         │ queue            ┌───────────┐
  │ payment      │──┼ webhook ─┼─►───────┤                  │ audit log │
  │ provider (E) │  ┊          ┊         ▼                  │ (store)   │
  └──────────────┘  ┊          ┊  ┌──────────────┐          └───────────┘
                    ┊ boundary ┊  │ pdf worker   │
                                  └──────────────┘
  STRIDE per element:  external S R | process S T R I D E | store T I D (+R for logs) | flow T I D
  risk = likelihood (3 if it crosses the boundary or is external, 2 process, 1 inside) x impact (1-3)
  each threat ─► control + test name   or   "accepted until <date> by <owner>"   ─► CI gate
visual_alt: >
  A data-flow diagram. Two external entities, the customer browser and the payment provider, sit outside a
  dotted trust boundary on the internet side. The browser sends HTTPS requests and the provider sends
  webhooks across the boundary into the receipts API process. The API writes to a PostgreSQL store and an
  audit log store, and sends jobs on a queue to a PDF worker process. Below the diagram, the STRIDE per
  element rule: external entities get spoofing and repudiation; processes get all six; stores and flows get
  tampering, information disclosure and denial of service, plus repudiation for logs. Risk is likelihood
  times impact, with likelihood 3 for anything crossing the boundary or external. Each threat leads to a
  control with a test name, or an accepted risk with a date and owner, and a CI gate checks this.
visual_caption: Draw the system, let STRIDE generate the questions, and make CI hold you to the answers.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Threat Modeling Cheat Sheet' for the four-question method and the data-flow diagram notation."}
  - {resource: owasp-top-ten, role: secondary, note: "Read the 'Insecure Design' category, which is about missing threat modelling and design-level controls."}
  - {resource: portswigger-academy, role: secondary, note: "Pick one topic per high risk in your model and do its first lab to see how the attack works in practice."}
walkthrough: |
  # threat_model.py    standard library only. The model is data: reviewed in pull requests, checked in CI.
  from dataclasses import dataclass
  from datetime import date

  # STRIDE per element: the threat kinds that apply to each kind of data-flow-diagram element.
  STRIDE = {"external": "SR", "process": "STRIDE", "store": "TID", "flow": "TID"}
  NAMES = {"S": "Spoofing", "T": "Tampering", "R": "Repudiation", "I": "Information disclosure",
           "D": "Denial of service", "E": "Elevation of privilege"}


  @dataclass(frozen=True)
  class Element:
      name: str
      kind: str                       # external | process | store | flow
      impact: int                     # 1-3: damage if an attack on this element succeeds
      crosses_boundary: bool = False  # flows only: does it enter from a less trusted zone?
      is_log: bool = False            # logs are stores where Repudiation also applies


  ELEMENTS = [
      Element("customer browser", "external", 2),
      Element("payment provider", "external", 3),
      Element("receipts API", "process", 3),
      Element("pdf worker", "process", 2),
      Element("postgres", "store", 3),
      Element("audit log", "store", 2, is_log=True),
      Element("browser -> API", "flow", 3, crosses_boundary=True),
      Element("webhook -> API", "flow", 3, crosses_boundary=True),
      Element("API -> worker queue", "flow", 2),
  ]

  # A decision for each threat we have looked at: (control, evidence). Evidence is the name of a test that
  # proves the control, or "accepted until YYYY-MM-DD by <owner>" for a risk the business chose to carry.
  REGISTER = {
      ("browser -> API", "T"): ("server recomputes prices from the catalogue", "test_client_cannot_set_the_price"),
      ("browser -> API", "I"): ("HTTPS only, HSTS on every response", "test_responses_set_hsts"),
      ("browser -> API", "D"): ("body size limit before parsing", "test_oversized_body_is_refused"),
      ("webhook -> API", "T"): ("HMAC signature over the raw body", "test_unsigned_or_tampered_webhook_is_refused"),
      ("webhook -> API", "I"): ("payload carries ids only, no card data", "accepted until 2027-06-30 by payments-lead"),
      ("webhook -> API", "D"): ("body size limit before parsing", "test_oversized_body_is_refused"),
      ("payment provider", "S"): ("same HMAC signature check", "test_unsigned_or_tampered_webhook_is_refused"),
      ("payment provider", "R"): ("store provider event ids", "accepted until 2027-03-31 by payments-lead"),
      ("receipts API", "E"): ("every query scoped to the caller", "test_user_cannot_read_another_users_receipt"),
  }


  def likelihood(el: Element) -> int:
      if el.kind == "external" or el.crosses_boundary:
          return 3                    # anyone on the internet can try
      return 2 if el.kind == "process" else 1


  def threats() -> list[dict]:
      out = []
      for el in ELEMENTS:
          for letter in STRIDE[el.kind] + ("R" if el.is_log else ""):
              control, evidence = REGISTER.get((el.name, letter), (None, None))
              out.append({"element": el.name, "stride": NAMES[letter], "risk": likelihood(el) * el.impact,
                          "control": control, "evidence": evidence})
      return sorted(out, key=lambda t: (-t["risk"], t["element"], t["stride"]))


  def gaps(found: list[dict], test_names: set[str], today: date, high: int = 9) -> list[str]:
      """What a reviewer must see: undecided high risks, missing tests and expired acceptances."""
      problems = []
      for t in found:
          what = f"risk {t['risk']} {t['stride']} on {t['element']}"
          ev = t["evidence"] or ""
          if t["control"] is None:
              if t["risk"] >= high:
                  problems.append(f"UNDECIDED {what}")
          elif ev.startswith("accepted until "):
              if date.fromisoformat(ev.split()[2]) < today:
                  problems.append(f"EXPIRED ACCEPTANCE {what}: {ev}")
          elif ev not in test_names:
              problems.append(f"MISSING TEST {what}: {ev}")
      return problems


  if __name__ == "__main__":
      found = threats()
      print(f"{len(found)} threats from {len(ELEMENTS)} elements")
      for t in found[:9]:
          print(f"  {t['risk']}  {t['stride']:<22} {t['element']:<17} {t['evidence'] or '-'}")
      print("risk 9:", sum(t["risk"] == 9 for t in found), "| risk 6:", sum(t["risk"] == 6 for t in found),
            "| decided:", sum(t["control"] is not None for t in found))
      problems = gaps(found, test_names=set(), today=date(2027, 4, 1))   # as if no tests existed yet
      print(len(problems), "problems, for example:")
      print("  " + "\n  ".join(problems[:2] + problems[-2:]))

  # receipts.py    A tiny service layer with one deliberately unsafe function. Run it only on your machine.
  import hashlib
  import hmac
  import json

  CATALOGUE = {"cable": 1200, "charger": 2500}            # prices in cents, owned by the server
  RECEIPTS = {1: {"owner": "alice", "total": 1200}, 2: {"owner": "bob", "total": 2500}}
  MAX_BODY = 10_000                                       # bytes
  WEBHOOK_KEY = b"dev-only-webhook-key"                   # from a secrets manager in production
  HEADERS = {"Strict-Transport-Security": "max-age=63072000; includeSubDomains"}


  class Refused(Exception):
      def __init__(self, status: int):
          super().__init__(status)
          self.status = status


  def parse(raw: bytes) -> dict:
      if len(raw) > MAX_BODY:                  # check the size BEFORE json.loads does any work
          raise Refused(413)
      return json.loads(raw)


  def checkout_unsafe(raw: bytes) -> dict:
      body = json.loads(raw)
      return {"charge": body["total"]}         # Tampering: the client chooses the price


  def checkout(raw: bytes) -> tuple[dict, dict]:
      body = parse(raw)
      total = 0
      for line in body["items"]:
          qty = line["qty"]
          if line["sku"] not in CATALOGUE or not isinstance(qty, int) or not 1 <= qty <= 100:
              raise Refused(422)
          total += CATALOGUE[line["sku"]] * qty
      return HEADERS, {"charge": total}        # any "total" the client sent is ignored


  def get_receipt(user: str, receipt_id: int) -> dict:
      receipt = RECEIPTS.get(receipt_id)
      if receipt is None or receipt["owner"] != user:
          raise Refused(404)                   # same answer for "not yours" and "missing"
      return receipt


  def payment_webhook(raw: bytes, signature: str) -> str:
      if len(raw) > MAX_BODY:
          raise Refused(413)
      expected = hmac.new(WEBHOOK_KEY, raw, hashlib.sha256).hexdigest()
      if not hmac.compare_digest(expected, signature):
          raise Refused(401)                   # verify the raw bytes before trusting any field
      return json.loads(raw)["event_id"]

  # test_receipts.py    each test is the evidence for one row of the threat register
  import hashlib
  import hmac
  import json

  import pytest

  import receipts
  from receipts import Refused


  def body(**fields) -> bytes:
      return json.dumps(fields).encode()


  def test_unsafe_checkout_lets_the_client_set_the_price():          # the attack, on our own code
      assert receipts.checkout_unsafe(body(items=[{"sku": "charger", "qty": 1}], total=1)) == {"charge": 1}


  def test_client_cannot_set_the_price():
      _, result = receipts.checkout(body(items=[{"sku": "charger", "qty": 1}], total=1))
      assert result == {"charge": 2500}
      for bad in ({"sku": "charger", "qty": -3}, {"sku": "charger", "qty": 1.5}, {"sku": "gold", "qty": 1}):
          with pytest.raises(Refused) as e:
              receipts.checkout(body(items=[bad]))
          assert e.value.status == 422


  def test_responses_set_hsts():
      headers, _ = receipts.checkout(body(items=[{"sku": "cable", "qty": 1}]))
      assert "max-age=63072000" in headers["Strict-Transport-Security"]


  def test_oversized_body_is_refused():
      huge = b'{"items": [' + b" " * receipts.MAX_BODY + b"]}"
      for call in (lambda: receipts.checkout(huge), lambda: receipts.payment_webhook(huge, "x")):
          with pytest.raises(Refused) as e:
              call()
          assert e.value.status == 413


  def test_user_cannot_read_another_users_receipt():
      assert receipts.get_receipt("alice", 1)["total"] == 1200
      for receipt_id in (2, 999):
          with pytest.raises(Refused) as e:
              receipts.get_receipt("alice", receipt_id)
          assert e.value.status == 404


  def test_unsigned_or_tampered_webhook_is_refused():
      raw = body(event_id="evt_1", status="paid")
      good = hmac.new(receipts.WEBHOOK_KEY, raw, hashlib.sha256).hexdigest()
      assert receipts.payment_webhook(raw, good) == "evt_1"
      for data, sig in ((raw, ""), (raw, "0" * 64), (raw.replace(b"evt_1", b"evt_2"), good)):
          with pytest.raises(Refused) as e:
              receipts.payment_webhook(data, sig)
          assert e.value.status == 401

  # test_threat_model.py    the CI gate: the model and the tests must agree
  import ast
  from datetime import date
  from pathlib import Path

  import threat_model
  from threat_model import Element, gaps, threats

  TODAY = date(2027, 1, 15)          # in your repository use date.today(), so acceptances really expire


  def names_of_tests() -> set[str]:
      tree = ast.parse(Path(__file__).with_name("test_receipts.py").read_text())
      return {n.name for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name.startswith("test_")}


  def test_every_high_risk_is_decided_and_every_control_is_tested():
      assert gaps(threats(), names_of_tests(), TODAY) == []


  def test_a_new_element_without_decisions_fails_the_gate(monkeypatch):
      monkeypatch.setattr(threat_model, "ELEMENTS",
                          threat_model.ELEMENTS + [Element("admin -> API", "flow", 3, crosses_boundary=True)])
      assert gaps(threats(), names_of_tests(), TODAY) == [
          "UNDECIDED risk 9 Denial of service on admin -> API",
          "UNDECIDED risk 9 Information disclosure on admin -> API",
          "UNDECIDED risk 9 Tampering on admin -> API",
      ]


  def test_acceptances_expire():
      problems = gaps(threats(), names_of_tests(), date(2027, 4, 1))
      assert problems == ["EXPIRED ACCEPTANCE risk 9 Repudiation on payment provider: "
                          "accepted until 2027-03-31 by payments-lead"]

  # $ python threat_model.py
  # 32 threats from 9 elements
  #   9  Denial of service      browser -> API    test_oversized_body_is_refused
  #   9  Information disclosure browser -> API    test_responses_set_hsts
  #   9  Tampering              browser -> API    test_client_cannot_set_the_price
  #   9  Repudiation            payment provider  accepted until 2027-03-31 by payments-lead
  #   9  Spoofing               payment provider  test_unsigned_or_tampered_webhook_is_refused
  #   9  Denial of service      webhook -> API    test_oversized_body_is_refused
  #   9  Information disclosure webhook -> API    accepted until 2027-06-30 by payments-lead
  #   9  Tampering              webhook -> API    test_unsigned_or_tampered_webhook_is_refused
  #   6  Repudiation            customer browser  -
  # risk 9: 8 | risk 6: 8 | decided: 9
  # 8 problems, for example:
  #   MISSING TEST risk 9 Denial of service on browser -> API: test_oversized_body_is_refused
  #   MISSING TEST risk 9 Information disclosure on browser -> API: test_responses_set_hsts
  #   MISSING TEST risk 9 Tampering on webhook -> API: test_unsigned_or_tampered_webhook_is_refused
  #   MISSING TEST risk 6 Elevation of privilege on receipts API: test_user_cannot_read_another_users_receipt
  # $ pytest -q
  # 9 passed in 0.01s        (the time varies by machine)
guided_exercise: >
  Put the four files in one folder and run `python threat_model.py`, then `pytest -q`. Read the first run
  line by line: 32 threats come from only 9 elements, which is why you generate them instead of trying to
  remember them. The last block pretends the date is 2027-04-01 and no tests exist, so it reports 7
  missing tests and 1 expired acceptance (8 problems, 4 shown). Now break the model on purpose, one change at
  a time, and run `pytest -q` after each. (1) Rename `test_responses_set_hsts` in `test_receipts.py`: the
  gate fails with MISSING TEST, because a control without its test is only a promise. (2) Delete the
  `("browser -> API", "D")` row from `REGISTER`: the gate fails with UNDECIDED. (3) Add a new element,
  `Element("admin console", "external", 3)`: two new risk-9 threats appear (Spoofing and Repudiation) and
  the gate fails until you add a decision for each. The two other gate tests fail as well, because they compare exact lists. Undo each change
  before the next.
independent_exercise: >
  Model the bookmarks API you built in the backend path (or any app of your own with a login and a
  database). List its elements with impact values, mark which flows cross a trust boundary, and add one
  flow you did not have before, such as an outgoing call to fetch page titles. Generate the threats, then
  write a decision for every risk-9 threat and at least three risk-6 ones. Each control must point at a real
  test in your project that fails if the control is removed; prove that by deleting each control once and
  watching its test fail. Accept at most two risks, each with an owner and an end date, and write one
  sentence on why carrying each risk is cheaper than fixing it now.
quiz:
  - id: q.secadv.1
    stem: In STRIDE, a webhook endpoint that accepts any POST claiming "payment succeeded" from anyone on the internet is mainly which threat to the payment provider entity?
    options: ["Denial of service", "Elevation of privilege", "Spoofing: anyone can pretend to be the provider", "Repudiation"]
    answer: 2
    explanation: Without a signature check, the API cannot tell the real provider from an impostor. Spoofing is about faking an identity; the fix is authenticating the sender, for example with an HMAC signature.
  - id: q.secadv.2
    stem: Why does the gate check that each control's test exists, not only that a control is written down?
    options: ["A control without a test is a promise; a test fails the build when someone later removes the control", "Tests make the threat model shorter", "pytest cannot run without a threat model", "Controls are not allowed in YAML"]
    answer: 0
    explanation: Controls get removed by refactors that nobody connects to security. A named test turns the decision into something CI enforces.
  - id: q.secadv.3
    stem: Your team adds an internal flow, "API -> search index", that never leaves your network. With this lesson's scoring, how does its risk compare to the "browser -> API" flow of the same impact?
    options: ["Higher, because internal systems trust each other", "Equal, because flows are all scored the same", "It has no threats, because it is internal", "Lower likelihood (1 instead of 3), so a lower score, but it still gets Tampering, Information disclosure and Denial of service threats to decide about"]
    answer: 3
    explanation: Internal flows are harder to reach, not impossible. Lower likelihood ranks them later; it does not remove them from the model.
  - id: q.secadv.4
    stem: What should an accepted risk in the register always carry?
    options: ["Nothing, accepting means forgetting it", "An owner and an end date, so someone revisits it and the gate fails when it expires", "A test that proves the attack works", "A risk score of 1"]
    answer: 1
    explanation: Accepting a risk is a business decision with a shelf life. The expiry check stops temporary decisions from becoming permanent by accident.
assignment: >
  Add a threat model as code to the app you will red-team in the capstone: its elements, a register with a
  decision for every high risk, and the gate test in CI. Commit it next to the tests it names, and add a line
  to your pull request template asking "did this change add an element or a flow?".
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## From one component to a system

A data-flow diagram has four kinds of element: external entities (people and systems you do not control),
processes (your code), data stores and data flows. A trust boundary is drawn wherever data enters from a
less trusted zone, such as the internet, another tenant or a third party. Most serious threats live on
flows that cross a boundary, so mark them first. Keep the diagram small enough to read: one box per
deployable service, not one per function.

## STRIDE per element, then rank

STRIDE names six threat kinds: Spoofing identity, Tampering with data, Repudiation (denying an action
because nothing proves it), Information disclosure, Denial of service and Elevation of privilege. Applying
only the kinds that fit each element type turns "think of attacks" into a checklist that a reviewer can
follow. Rank the results with a simple likelihood times impact score. The numbers are rough on purpose:
they decide what to fix first, not what to ignore.

## Decisions that CI can check

Every threat ends in a decision: mitigate (a control plus the test that proves it), accept (an owner and an
end date), transfer (for example to a payment provider) or avoid (remove the feature). Keeping the model as
data next to the code means a pull request that adds a flow also shows the threats it adds, and the gate
fails until someone decides. Revisit the model whenever an element, a flow or a trust boundary changes.
