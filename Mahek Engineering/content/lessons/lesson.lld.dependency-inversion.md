---
id: lesson.lld.dependency-inversion
title: "SOLID 3: dependency inversion and putting SOLID together"
type: text
track: lld
topics: [SOLID]
est_min: 55
objectives:
  - State the dependency inversion principle and recognise a high-level class that builds its own database, mail or clock objects.
  - Define the abstractions the business logic needs as Protocols, and pass implementations in through the constructor.
  - Wire real implementations in one composition root, and fakes in tests, without changing the business logic.
  - Judge when applying SOLID helps and when it only adds layers.
prerequisites: [lesson.lld.liskov-interface-segregation, lesson.sef.testing.test-doubles-and-what-to-test]
real_world: >
  A signup handler that opens its own database connection, talks to a real mail server and reads the system
  clock cannot be tested without all three, so it usually is not tested at all. Dependency inversion is the
  idea behind FastAPI's `Depends`, behind test fakes, and behind swapping SQLite for PostgreSQL or one email
  provider for another with a change in one file. It is the SOLID principle with the most direct payoff in
  backend code.
visual: |
  BEFORE: policy depends on details              AFTER: both depend on abstractions the policy owns
  ┌─────────────────────┐                        ┌──────────────────────┐   «Protocol» UserRepository
  │ SignupServiceBefore │                        │ SignupService        │──►«Protocol» Mailer
  │  SqliteUsers(...)  ─┼──► sqlite3            │ (users, mailer,      │──►Clock = Callable[[], datetime]
  │  SmtpMailer(...)   ─┼──► SMTP server        │  clock) passed in    │          ▲            ▲
  │  datetime.now()    ─┼──► real clock          └──────────────────────┘          │            │
  └─────────────────────┘                                          SqliteUsers, SmtpMailer   InMemoryUsers, FakeMailer,
   untestable offline; change a detail,                            datetime.now               fixed clock
   edit the policy                                                 (wired in build_service)   (wired in tests)
visual_alt: >
  Before, the signup service creates a SQLite repository, an SMTP mailer and reads the real clock itself, so it
  depends directly on those details and cannot be tested offline. After, the signup service depends on three
  abstractions it defines: a UserRepository protocol, a Mailer protocol and a clock function. Real
  implementations are wired together in one build function, and in-memory fakes and a fixed clock are wired in
  the tests.
visual_caption: High-level policy defines the interfaces; low-level details implement them and are plugged in from outside.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "Use the SOLID video in the playlist for a second explanation of dependency inversion."}
  - {resource: pytest-docs, role: supplementary, note: "The fixtures documentation shows how to build fakes once and share them between tests."}
walkthrough: |
  # Dependency inversion: a signup service you can test offline. Run: python3 signup.py
  import smtplib
  import sqlite3
  from dataclasses import dataclass
  from datetime import date, datetime, timedelta, timezone
  from email.message import EmailMessage
  from typing import Callable, Protocol


  @dataclass(frozen=True)
  class User:
      email: str
      trial_ends: date


  # ===== low-level details =====
  class SqliteUsers:
      def __init__(self, path: str) -> None:
          self.conn = sqlite3.connect(path)
          self.conn.execute("CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, trial_ends TEXT NOT NULL)")

      def add(self, user: User) -> None:
          with self.conn:                                  # commits, or rolls back on error
              self.conn.execute("INSERT INTO users VALUES (?, ?)", (user.email, user.trial_ends.isoformat()))

      def by_email(self, email: str) -> User | None:
          row = self.conn.execute("SELECT email, trial_ends FROM users WHERE email = ?", (email,)).fetchone()
          return User(row[0], date.fromisoformat(row[1])) if row else None


  class SmtpMailer:
      def __init__(self, host: str, port: int) -> None:
          self.host, self.port = host, port

      def send(self, to: str, subject: str, body: str) -> None:
          msg = EmailMessage()
          msg["From"], msg["To"], msg["Subject"] = "lab@example.com", to, subject
          msg.set_content(body)
          with smtplib.SMTP(self.host, self.port, timeout=2) as smtp:
              smtp.send_message(msg)


  # ===== BEFORE: the policy builds its own details =====
  class SignupServiceBefore:
      def __init__(self) -> None:
          self.users = SqliteUsers(":memory:")             # fixed choice of database
          self.mailer = SmtpMailer("localhost", 2525)      # needs a real mail server
          # and datetime.now() below: tests cannot pick the date

      def signup(self, email: str) -> User:
          user = User(email, (datetime.now(timezone.utc) + timedelta(days=14)).date())
          self.users.add(user)
          self.mailer.send(email, "Welcome", f"Your trial ends on {user.trial_ends.isoformat()}.")
          return user


  # ===== AFTER: the policy owns small abstractions; details are passed in =====
  class UserRepository(Protocol):
      def add(self, user: User) -> None: ...
      def by_email(self, email: str) -> User | None: ...


  class Mailer(Protocol):
      def send(self, to: str, subject: str, body: str) -> None: ...


  Clock = Callable[[], datetime]


  class SignupService:
      def __init__(self, users: UserRepository, mailer: Mailer, clock: Clock, trial_days: int = 14) -> None:
          self.users, self.mailer, self.clock, self.trial_days = users, mailer, clock, trial_days

      def signup(self, email: str) -> User:
          email = email.strip().lower()
          if "@" not in email:
              raise ValueError(f"not an email address: {email!r}")
          if self.users.by_email(email) is not None:
              raise ValueError(f"{email} is already registered")
          user = User(email, (self.clock() + timedelta(days=self.trial_days)).date())
          self.users.add(user)
          self.mailer.send(email, "Welcome", f"Your trial ends on {user.trial_ends.isoformat()}.")
          return user


  def build_service(db_path: str, smtp_host: str, smtp_port: int) -> SignupService:
      """The composition root: the one place that knows which details are used in production."""
      return SignupService(SqliteUsers(db_path), SmtpMailer(smtp_host, smtp_port), lambda: datetime.now(timezone.utc))


  # ===== test doubles =====
  class InMemoryUsers:
      def __init__(self) -> None:
          self._by_email: dict[str, User] = {}

      def add(self, user: User) -> None:
          self._by_email[user.email] = user

      def by_email(self, email: str) -> User | None:
          return self._by_email.get(email)


  class FakeMailer:
      def __init__(self) -> None:
          self.outbox: list[tuple[str, str, str]] = []

      def send(self, to: str, subject: str, body: str) -> None:
          self.outbox.append((to, subject, body))


  def fixed_clock() -> datetime:
      return datetime(2027, 1, 20, 9, 30, tzinfo=timezone.utc)


  def check_signup(users: UserRepository) -> None:
      mailer = FakeMailer()
      service = SignupService(users, mailer, fixed_clock)
      user = service.signup("  Ana@Example.com ")
      assert user == User("ana@example.com", date(2027, 2, 3))           # 20 Jan + 14 days
      assert users.by_email("ana@example.com") == user
      assert mailer.outbox == [("ana@example.com", "Welcome", "Your trial ends on 2027-02-03.")]
      for bad in ("ana@example.com", "no-at-sign"):
          try:
              service.signup(bad)
              raise AssertionError(f"{bad!r} should be refused")
          except ValueError:
              pass
      assert len(mailer.outbox) == 1                                      # refused signups send nothing


  def test_after_with_fakes_and_with_sqlite() -> None:
      check_signup(InMemoryUsers())          # fast, no I/O
      check_signup(SqliteUsers(":memory:"))  # the real repository passes the same test


  def test_before_needs_a_mail_server() -> None:
      service = SignupServiceBefore()
      try:
          service.signup("ana@example.com")
          print("before: an SMTP server answered on port 2525")
      except OSError as e:                    # usually ConnectionRefusedError
          print("before: cannot run offline:", type(e).__name__)
          # and the user row was written before the mail failed:
          assert service.users.by_email("ana@example.com") is not None


  if __name__ == "__main__":
      test_after_with_fakes_and_with_sqlite()
      print("passed test_after_with_fakes_and_with_sqlite")
      test_before_needs_a_mail_server()

  # Output:
  # passed test_after_with_fakes_and_with_sqlite
  # before: cannot run offline: ConnectionRefusedError
guided_exercise: >
  Run the walkthrough (the last line assumes nothing listens on local port 2525, which is normal). Notice the
  second finding in the BEFORE test: the user was saved even though the welcome email failed. Decide whether the
  AFTER service should behave differently, and write a test for your choice using a `FailingMailer` fake whose
  `send` raises `ConnectionError`. Then change the trial to 30 days for sign-ups on a weekend, and test a Saturday
  and a Monday with two fixed clocks; you should not need to touch the database or mail classes.
independent_exercise: >
  Take a function that reads a file, calls a web API with `urllib.request` and writes a result into SQLite (or
  write one: fetch an exchange rate and store it). Refactor it so the business logic receives a `RateSource`,
  a `RateStore` and a clock, all as Protocols or callables. Write tests with fakes only, then one composition-root
  function that wires the real ones. Finally list, for each of the five SOLID principles, one place in your
  result where it applies, or say why it does not.
quiz:
  - id: q.lldsolid.9
    stem: What does the dependency inversion principle say?
    options: ["Low-level modules should import high-level ones", "High-level policy should not depend on low-level details; both should depend on abstractions, which the policy defines", "Every class needs an interface", "Dependencies should be installed with pip"]
    answer: 1
    explanation: The signup rules define `UserRepository` and `Mailer`; SQLite and SMTP implement them. The arrows point at the abstractions.
  - id: q.lldsolid.10
    stem: Why is `datetime.now()` inside business logic a testing problem, and what is the fix?
    options: ["It is slow; cache it", "Results change with the real date, so tests cannot check exact values; pass a clock in and use a fixed clock in tests", "It is deprecated", "It only works in UTC"]
    answer: 1
    explanation: Time is a dependency like a database. A clock argument makes date rules testable for any day you choose.
  - id: q.lldsolid.11
    stem: What is a composition root?
    options: ["The base class of every service", "The one place, near program start-up, that creates the real implementations and passes them into the objects that need them", "The root directory of the project", "A database table"]
    answer: 1
    explanation: Only it knows the concrete classes, so swapping SQLite for PostgreSQL changes one function.
  - id: q.lldsolid.12
    stem: A 40-line script runs once a month. A teammate wants five Protocols and a factory for it "to follow SOLID". What is the best response?
    options: ["Agree; SOLID applies to all code equally", "Keep it simple until there is a real second implementation, a test that needs a fake, or a change that keeps hitting the same code", "Rewrite it with inheritance instead", "Delete the tests"]
    answer: 1
    explanation: SOLID is a set of tools for code that changes. Extra layers have a cost; add them when a real need appears.
assignment: >
  In your FastAPI project (or any service of yours), find one endpoint or function that creates its own
  database, HTTP client or clock. Make it receive them instead, through constructor arguments or FastAPI
  `Depends`, define the Protocols it needs, and write tests that use fakes. Keep the real wiring in one place.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Invert the dependency

The dependency inversion principle (DIP) says high-level policy (who may sign up, how long a trial lasts) should
not depend on low-level details (SQLite, an SMTP server, the system clock). Both should depend on abstractions,
and the abstractions belong to the policy: `SignupService` says it needs something with `add` and `by_email`
and something with `send`, and the details are written to fit. In Python the abstractions are usually
Protocols or plain callables, and the details arrive as constructor arguments, which is dependency injection.

## Wire it once

Something still has to create the real objects. Do it in one place, the composition root: `build_service`, a
`main()` function, or FastAPI dependencies. Tests build the same service with fakes and a fixed clock and run in
milliseconds. Because the real `SqliteUsers` follows the same protocol, it can pass the very same test, which is
a contract test for the repository.

## SOLID together, in proportion

Each principle answers a kind of change. SRP: different reasons to change live in different units. OCP: a
common change (a new rule) is a new class. LSP: every implementation keeps the promises of its type. ISP:
interfaces stay small, so promises stay honest. DIP: policy owns the interfaces and details plug in. They are
tools, not goals. Apply them where code is changing, is hard to test or has a second implementation; a small
script with one job and no tests to write needs none of this.
