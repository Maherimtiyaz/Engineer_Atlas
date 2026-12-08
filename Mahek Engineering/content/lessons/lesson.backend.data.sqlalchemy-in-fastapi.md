---
id: lesson.backend.data.sqlalchemy-in-fastapi
title: A database session per request in FastAPI
type: text
track: backend
topics: [PostgreSQL, FastAPI, API testing]
est_min: 50
objectives:
  - Give each request its own SQLAlchemy session with a `yield` dependency.
  - Turn a database constraint error into the right HTTP status, such as 409 for a duplicate.
  - Test database endpoints against a separate test database with a dependency override.
prerequisites: [lesson.backend.data.sqlalchemy-orm, lesson.backend.fastapi.dependencies-and-testing]
real_world: >
  This is the shape of most Python APIs in production: one session per request, closed when the response is
  sent, and constraints in the database as the last line of defence. Tests that run against a real
  PostgreSQL catch the bugs that an in-memory fake hides, such as a missing unique constraint.
visual: |
  request ──► get_session() ── opens Session ──► endpoint(session) ── commit / rollback
                    │                                                      │
                    └──────────── after the response: session closed ◄─────┘

  duplicate name ──► INSERT ──► UNIQUE violation ──► IntegrityError ──► rollback ──► 409 Conflict
visual_alt: >
  A request reaches get_session, which opens a session and passes it to the endpoint; the endpoint commits
  or rolls back, and the session is closed after the response. Below, a duplicate name causes an INSERT that
  violates a UNIQUE constraint, raising IntegrityError, which the endpoint rolls back and turns into a 409
  Conflict response.
visual_caption: The dependency owns the session's lifetime; the endpoint owns the transaction.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read 'Dependencies with yield' and 'SQL (Relational) Databases'."}
  - {resource: sqlalchemy-tutorial, role: secondary, note: "Read 'Working with Transactions and the DBAPI'."}
walkthrough: |
  # app.py     (pip install "fastapi[standard]" sqlalchemy "psycopg[binary]" pytest)
  from collections.abc import Iterator
  
  from fastapi import Depends, FastAPI, HTTPException
  from pydantic import BaseModel
  from sqlalchemy import String, create_engine, select
  from sqlalchemy.exc import IntegrityError
  from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker
  
  engine = create_engine("postgresql+psycopg://lab:lab@localhost:5432/lab_lesson")
  SessionLocal = sessionmaker(engine)
  
  
  class Base(DeclarativeBase):
      pass
  
  
  class Tag(Base):
      __tablename__ = "tags"
      id: Mapped[int] = mapped_column(primary_key=True)
      name: Mapped[str] = mapped_column(String(50), unique=True)
  
  
  class TagIn(BaseModel):
      name: str
  
  
  class TagOut(BaseModel):
      id: int
      name: str
  
  
  app = FastAPI()
  
  
  def get_session() -> Iterator[Session]:
      with SessionLocal() as session:   # one session per request, closed after the response
          yield session
  
  
  @app.post("/tags", status_code=201, response_model=TagOut)
  def create_tag(data: TagIn, session: Session = Depends(get_session)):
      tag = Tag(name=data.name)
      session.add(tag)
      try:
          session.commit()
      except IntegrityError:            # the UNIQUE constraint said no
          session.rollback()
          raise HTTPException(status_code=409, detail="Tag already exists.")
      return TagOut(id=tag.id, name=tag.name)
  
  
  @app.get("/tags", response_model=list[TagOut])
  def list_tags(session: Session = Depends(get_session)):
      tags = session.scalars(select(Tag).order_by(Tag.name))
      return [TagOut(id=t.id, name=t.name) for t in tags]

  # test_app.py   (run with: pytest -q)
  import pytest
  from fastapi.testclient import TestClient
  from sqlalchemy import create_engine
  from sqlalchemy.orm import sessionmaker
  
  from app import Base, app, get_session
  
  test_engine = create_engine("postgresql+psycopg://lab:lab@localhost:5432/lab_lesson_test")
  TestSession = sessionmaker(test_engine)
  
  
  @pytest.fixture
  def client():
      Base.metadata.drop_all(test_engine)      # a clean schema for every test
      Base.metadata.create_all(test_engine)
  
      def session_for_tests():
          with TestSession() as session:
              yield session
  
      app.dependency_overrides[get_session] = session_for_tests
      yield TestClient(app)
      app.dependency_overrides.clear()
  
  
  def test_create_then_list(client):
      assert client.post("/tags", json={"name": "sql"}).status_code == 201
      client.post("/tags", json={"name": "api"})
      assert [t["name"] for t in client.get("/tags").json()] == ["api", "sql"]
  
  
  def test_duplicate_name_is_409(client):
      client.post("/tags", json={"name": "sql"})
      r = client.post("/tags", json={"name": "sql"})
      assert r.status_code == 409 and r.json() == {"detail": "Tag already exists."}

  # Create the real table once:  python -c "from app import Base, engine; Base.metadata.create_all(engine)"
  # Then: fastapi dev app.py     and try POST /tags twice with the same name at /docs.
guided_exercise: >
  Create two empty databases, one for the app and one for tests, and set the two URLs. Run `pytest -q` and
  see both tests pass. Then remove `unique=True` from `Tag.name` and run the tests again: the duplicate test
  fails, because nothing stops the second insert any more. Put it back.
independent_exercise: >
  Add `DELETE /tags/{tag_id}` (204, or 404 if it does not exist) and `PATCH /tags/{tag_id}` to rename a tag
  (200, 404, or 409 if the new name is taken). Write a test for every status code. Read the database URLs
  from environment variables instead of hard-coding them.
quiz:
  - id: q.data.8
    stem: Why does `get_session` use `yield` inside `with SessionLocal() as session:`?
    options: ["So the endpoint runs faster", "So the endpoint gets the session, and the session is closed after the response even if the endpoint raised", "Because FastAPI only accepts generators as dependencies", "So all requests share one session"]
    answer: 1
    explanation: Code after the yield (here, leaving the with block) runs when the request is done, so connections go back to the pool.
  - id: q.data.9
    stem: Two clients create the tag "sql" at the same moment. Why check for `IntegrityError` instead of first running a SELECT to see if the name exists?
    options: ["SELECT is not allowed in a POST endpoint", "Both SELECTs can find nothing, then both INSERTs run; only the UNIQUE constraint reliably stops the second one", "IntegrityError is faster to type", "SQLAlchemy forbids reading before writing"]
    answer: 1
    explanation: Check-then-insert is a race. The database constraint is checked at the moment of the insert, so it always wins.
  - id: q.data.10
    stem: What does `app.dependency_overrides[get_session] = session_for_tests` change?
    options: ["Every endpoint that depends on get_session gets a session on the test database instead", "It creates the tables", "It speeds up the tests by skipping the database", "Nothing until the app restarts"]
    answer: 0
    explanation: The endpoints keep their code; only the dependency they receive is swapped while the test runs.
assignment: >
  Connect your bookmarks API to PostgreSQL with a session dependency. Duplicate URLs for the same user must
  return 409 because of a unique constraint, and your tests must run against a separate test database that
  is reset for each test.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## One session per request

`sessionmaker(engine)` makes a factory for sessions. The dependency opens one with `with`, `yield`s it to the
endpoint, and leaves the `with` block when the request is done, which closes the session and returns its
connection to the engine's pool. Every request gets a fresh session, so one request's half-finished changes
never leak into another.

## Constraints become status codes

Let the database enforce the rules it can: `unique`, `nullable=False`, foreign keys. When a commit breaks
one, SQLAlchemy raises `IntegrityError`. Roll back, then raise the `HTTPException` the client should see,
such as 409 for a duplicate or 404 for a missing parent. Checking first with a SELECT is not enough, because
two requests can pass the check at the same time.

## Testing against a real database

Point the tests at a separate database, never the one with real data. The fixture rebuilds the schema
before each test, so every test starts from empty tables, and overrides `get_session` so every endpoint
uses that database. With many tests, a faster pattern is to run each test inside a transaction that is
rolled back at the end. Rebuilding the schema is the simplest correct start.
