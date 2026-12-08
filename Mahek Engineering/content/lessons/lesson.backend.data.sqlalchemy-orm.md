---
id: lesson.backend.data.sqlalchemy-orm
title: Models and queries with the SQLAlchemy ORM
type: text
track: backend
topics: [PostgreSQL]
est_min: 50
objectives:
  - Declare tables as typed Python classes with `Mapped` and `mapped_column`.
  - Add, commit and query rows with a `Session` and `select()`.
  - Spot the N+1 query problem and fix it with `selectinload`.
prerequisites: [lesson.backend.data.sql-from-python, lesson.cs.dbms.keys]
real_world: >
  Most Python backends use an ORM for everyday reads and writes: the model classes document the schema, the
  queries are checked by your editor, and values are always sent as parameters. The ORM still runs SQL, and
  the classic way it gets slow, one extra query per row, is easy to cause and easy to fix once you can see it.
visual: |
  class Book(Base)            ──►  CREATE TABLE books (id, title, author_id → authors.id)
  session.add(book); commit() ──►  INSERT INTO books …           (in one transaction)
  select(Book).where(...)     ──►  SELECT … FROM books WHERE …

  N+1:  SELECT authors            then  SELECT books WHERE author_id = 1
                                        SELECT books WHERE author_id = 2   … one per author
  selectinload:  SELECT authors   then  SELECT books WHERE author_id IN (1, 2, …)
visual_alt: >
  A model class maps to a CREATE TABLE statement, session.add and commit map to an INSERT in one transaction,
  and select maps to a SELECT. Below, the N+1 pattern runs one query for authors and then one query per
  author for their books; selectinload runs one query for authors and one for all their books.
visual_caption: The ORM writes the SQL; you still decide how many queries it sends.
references:
  - {resource: sqlalchemy-tutorial, role: primary, note: "Read 'Working with ORM Data' and 'Working with ORM Related Objects'."}
walkthrough: |
  # pip install sqlalchemy "psycopg[binary]"
  from sqlalchemy import ForeignKey, String, create_engine, select
  from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, selectinload


  class Base(DeclarativeBase):
      pass


  class Author(Base):
      __tablename__ = "authors"
      id: Mapped[int] = mapped_column(primary_key=True)
      name: Mapped[str] = mapped_column(String(100), unique=True)
      books: Mapped[list["Book"]] = relationship(back_populates="author")


  class Book(Base):
      __tablename__ = "books"
      id: Mapped[int] = mapped_column(primary_key=True)
      title: Mapped[str] = mapped_column(String(200))
      author_id: Mapped[int] = mapped_column(ForeignKey("authors.id"), index=True)
      author: Mapped[Author] = relationship(back_populates="books")


  engine = create_engine("postgresql+psycopg://lab:lab@localhost:5432/lab_lesson")
  Base.metadata.drop_all(engine)
  Base.metadata.create_all(engine)

  with Session(engine) as session:
      session.add_all([
          Author(name="Ada", books=[Book(title="Notes on the Engine")]),
          Author(name="Grace", books=[Book(title="Compilers"), Book(title="COBOL")]),
      ])
      session.commit()

  with Session(engine) as session:
      stmt = select(Book).join(Book.author).where(Author.name == "Grace").order_by(Book.title)
      for book in session.scalars(stmt):
          print(book.title, "by", book.author.name)

      # One query for the authors, one for all their books: no query per author.
      authors = session.scalars(select(Author).options(selectinload(Author.books)).order_by(Author.name))
      for a in authors:
          print(a.name, [b.title for b in a.books])

  # Output:
  # COBOL by Grace
  # Compilers by Grace
  # Ada ['Notes on the Engine']
  # Grace ['Compilers', 'COBOL']
guided_exercise: >
  Run the script with `create_engine(..., echo=True)` to print every SQL statement. Then remove
  `.options(selectinload(Author.books))` and run it again. Count the `SELECT ... FROM books` statements in
  each run: with two authors you should see one extra query without `selectinload`, and with 100 authors it
  would be 100.
independent_exercise: >
  Add a `published: Mapped[int]` year to `Book`. Write `books_since(session, year)`, which returns the titles
  of books published in or after that year, newest first, using `select`, `where` and `order_by`. Then write
  `book_counts(session)`, which returns `{author_name: number_of_books}` with one query, using
  `func.count` and `group_by`.
quiz:
  - id: q.data.5
    stem: What does `session.commit()` do after `session.add(book)`?
    options: ["Nothing until the program exits", "Sends the pending INSERT and commits the transaction, so the row is stored", "Only checks the types of the fields", "Creates the books table"]
    answer: 1
    explanation: The session collects changes and writes them in one transaction when you commit.
  - id: q.data.6
    stem: A page lists 50 authors and, for each one, `author.books`. Without any loader option, how many queries does that take?
    options: ["1", "2", "51", "100"]
    answer: 2
    explanation: One query for the authors, then one lazy query per author for their books. That is the N+1 problem.
  - id: q.data.7
    stem: Why does the example put `index=True` on `Book.author_id`?
    options: ["Foreign keys are required to be indexed", "Queries that find an author's books filter on author_id, and PostgreSQL does not index foreign key columns for you", "It makes the column unique", "SQLAlchemy needs it to build the relationship"]
    answer: 1
    explanation: PostgreSQL indexes primary keys and UNIQUE columns automatically, but not the referencing side of a foreign key.
assignment: >
  Move your bookmarks storage to SQLAlchemy models: a `Bookmark` and a `Tag` with a many-to-many link table.
  Write a function that lists bookmarks with their tags in at most two queries, and prove it by counting
  statements with `echo=True`.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Models

A model is a class that inherits from your `DeclarativeBase`. `Mapped[int]` gives the Python type, and
`mapped_column(...)` adds the database details: primary key, length, `unique`, `ForeignKey`, `index`.
`Base.metadata.create_all(engine)` creates missing tables, which is fine for learning and tests. Real
projects change the schema with a migration tool such as Alembic, so changes are versioned and can be
reviewed.

## Sessions and queries

A `Session` is a unit of work: `add` new objects, change attributes, then `commit()` to write everything in
one transaction, or `rollback()` to drop it. `select(Model).where(...).order_by(...)` builds a query and
`session.scalars(stmt)` runs it and gives model objects. Values in `where` are always sent as parameters.

## Relationships and N+1

`relationship()` lets you write `book.author` and `author.books`. By default the related rows are loaded
lazily, the first time you touch the attribute, with one query each time. In a loop over many rows that
becomes N+1 queries. `selectinload(Author.books)` loads all the related rows in one more query. Turning on
`echo=True` while developing is the simplest way to see what the ORM sends.
