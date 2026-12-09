---
id: lesson.sec.owasp-injection-access-control
title: "OWASP hands-on: SQL injection and broken access control"
type: text
track: backend
topics: [OWASP Top 10, Authorization]
est_min: 55
objectives:
  - Build a tiny, deliberately vulnerable FastAPI shop and run SQL injection against it locally, including a UNION that reads another table.
  - Fix the injection with query parameters and prove the fix with tests that replay the attack strings.
  - Find and fix two broken access control bugs (an IDOR on orders and mass assignment of a role) with an owner check in the query and a strict Pydantic model.
prerequisites: [lesson.backend.data.sql-from-python, lesson.backend.auth-jobs.authorization]
real_world: >
  Broken access control is first in the OWASP Top 10 and injection has been near the top of the list for many years.
  Both are found in real code reviews every week, usually in endpoints that "work" in every normal test.
  Learning to attack your own code, and then to write the test that replays the attack, is how security
  engineers make sure a fixed bug stays fixed.
visual: |
  GET /unsafe/search?q=' UNION SELECT id, name, api_key FROM users --

  SQL the server runs:
    SELECT id, name, price FROM products WHERE hidden = 0 AND name LIKE '%' UNION
    SELECT id, name, api_key FROM users --%'
                                        └─ the rest is now a comment
    ──► rows from products AND every user's API key          ✗ injection

  GET /search   "… name LIKE ?"  +  value "%' UNION SELECT …%"  ──► no match, []   ✓

  GET /orders/2  as ada   "WHERE id = ? AND user_id = ?" (2, ada's id) ──► 404    ✓
  PATCH /me {"role": "admin"} ──► ProfileUpdate(extra="forbid") ──► 422           ✓
visual_alt: >
  An attacker sends a search term that closes the quoted string and adds a UNION SELECT of the users table,
  then comments out the rest. Pasted into the SQL text, the query returns products and every user's API key.
  The fixed search sends the term as a parameter value, so it is just an odd product name and nothing
  matches. Below, Ada asking for Bob's order gets 404 because the query also filters on her user id, and a
  PATCH that tries to set her role to admin is rejected with 422 by a model that forbids unknown fields.
visual_caption: Injection and access-control bugs come from trusting input; the fixes keep input in its place.
references:
  - {resource: owasp-top-ten, role: primary, note: "Read Broken Access Control and Injection on the current Top 10 list."}
  - {resource: owasp-cheat-sheets, role: secondary, note: "Read the 'SQL Injection Prevention Cheat Sheet' and the 'Mass Assignment Cheat Sheet'."}
  - {resource: portswigger-academy, role: secondary, note: "Do the first labs of the 'SQL injection' and 'Access control' topics; the labs are built to be attacked."}
  - {resource: owasp-juice-shop, role: secondary, note: "A larger deliberately insecure shop to practise on, run locally."}
walkthrough: |
  # Install: pip install fastapi httpx2 pytest
  # Put every file below in one folder.

  # shop_app.py   A deliberately vulnerable app. Run it only on your own machine.
  import sqlite3

  from fastapi import Depends, FastAPI, Header, HTTPException
  from pydantic import BaseModel, ConfigDict

  db = sqlite3.connect(":memory:", check_same_thread=False)
  db.executescript("""
  CREATE TABLE users    (id INTEGER PRIMARY KEY, name TEXT, role TEXT, api_key TEXT UNIQUE);
  CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price INTEGER, hidden INTEGER);
  CREATE TABLE orders   (id INTEGER PRIMARY KEY, user_id INTEGER, item TEXT);
  INSERT INTO users    VALUES (1, 'ada', 'customer', 'key-ada'), (2, 'bob', 'customer', 'key-bob'),
                              (3, 'root', 'admin', 'key-root-very-secret');
  INSERT INTO products VALUES (1, 'Laptop stand', 25, 0), (2, 'USB cable', 5, 0),
                              (3, 'Prototype (unreleased)', 999, 1);
  INSERT INTO orders   VALUES (1, 1, 'Laptop stand'), (2, 2, 'USB cable');
  """)
  app = FastAPI()

  # ===== Injection =====
  @app.get("/unsafe/search")
  def search_unsafe(q: str):
      sql = f"SELECT id, name, price FROM products WHERE hidden = 0 AND name LIKE '%{q}%'"
      return db.execute(sql).fetchall()            # input becomes part of the SQL

  @app.get("/search")
  def search(q: str):
      sql = "SELECT id, name, price FROM products WHERE hidden = 0 AND name LIKE ?"
      return db.execute(sql, (f"%{q}%",)).fetchall()   # input is only ever a value

  # ===== Broken access control =====
  def current_user(authorization: str = Header(default="")) -> dict:
      row = db.execute("SELECT id, name, role FROM users WHERE api_key = ?",
                       (authorization.removeprefix("Bearer "),)).fetchone()
      if row is None:
          raise HTTPException(status_code=401, detail="Unknown API key.")
      return {"id": row[0], "name": row[1], "role": row[2]}

  @app.get("/unsafe/orders/{order_id}")
  def order_unsafe(order_id: int, user: dict = Depends(current_user)):
      row = db.execute("SELECT id, user_id, item FROM orders WHERE id = ?", (order_id,)).fetchone()
      if row is None:
          raise HTTPException(status_code=404)
      return row                                    # logged in, but whose order is it?

  @app.get("/orders/{order_id}")
  def order(order_id: int, user: dict = Depends(current_user)):
      row = db.execute("SELECT id, user_id, item FROM orders WHERE id = ? AND user_id = ?",
                       (order_id, user["id"])).fetchone()     # the owner check is in the query
      if row is None:
          raise HTTPException(status_code=404)
      return row

  @app.patch("/unsafe/me")
  def update_me_unsafe(changes: dict, user: dict = Depends(current_user)):
      for column, value in changes.items():         # mass assignment: the client picks the columns
          db.execute(f"UPDATE users SET {column} = ? WHERE id = ?", (value, user["id"]))
      return db.execute("SELECT name, role FROM users WHERE id = ?", (user["id"],)).fetchone()

  class ProfileUpdate(BaseModel):
      model_config = ConfigDict(extra="forbid")     # unknown fields such as "role" -> 422
      name: str

  @app.patch("/me")
  def update_me(changes: ProfileUpdate, user: dict = Depends(current_user)):
      db.execute("UPDATE users SET name = ? WHERE id = ?", (changes.name, user["id"]))
      return db.execute("SELECT name, role FROM users WHERE id = ?", (user["id"],)).fetchone()

  # attack.py   (run with: python attack.py)  Only ever against your own local app.
  from fastapi.testclient import TestClient
  from shop_app import app

  client = TestClient(app)
  ada = {"Authorization": "Bearer key-ada"}

  print(client.get("/unsafe/search", params={"q": "cable"}).json())
  print(client.get("/unsafe/search", params={"q": "' OR 1=1 --"}).json())
  print(client.get("/unsafe/search", params={"q": "' UNION SELECT id, name, api_key FROM users --"}).json())
  print(client.get("/search", params={"q": "' UNION SELECT id, name, api_key FROM users --"}).json())

  print(client.get("/unsafe/orders/2", headers=ada).json())        # Bob's order
  print(client.get("/orders/2", headers=ada).status_code)

  print(client.patch("/unsafe/me", json={"role": "admin"}, headers=ada).json())
  print(client.patch("/me", json={"name": "Ada", "role": "admin"}, headers=ada).status_code)

  # Output:
  # [[2, 'USB cable', 5]]
  # [[1, 'Laptop stand', 25], [2, 'USB cable', 5], [3, 'Prototype (unreleased)', 999]]   <- hidden row
  # [[1, 'Laptop stand', 25], [1, 'ada', 'key-ada'], [2, 'USB cable', 5], [2, 'bob', 'key-bob'], [3, 'root', 'key-root-very-secret']]
  # []                        <- the fixed search looked for a product with that odd name
  # [2, 2, 'USB cable']       <- Ada read Bob's order
  # 404
  # ['ada', 'admin']          <- Ada made herself an admin
  # 422

  # test_shop.py   (run with: pytest -q   ->  7 passed)
  import pytest
  from fastapi.testclient import TestClient

  from shop_app import app, db

  client = TestClient(app)
  ADA, BOB = {"Authorization": "Bearer key-ada"}, {"Authorization": "Bearer key-bob"}

  @pytest.fixture(autouse=True)
  def reset_users():
      yield
      db.execute("UPDATE users SET name = 'ada', role = 'customer' WHERE id = 1")

  def test_unsafe_search_leaks_api_keys():           # documents the bug the fix removes
      rows = client.get("/unsafe/search", params={"q": "' UNION SELECT id, name, api_key FROM users --"}).json()
      assert [3, "root", "key-root-very-secret"] in rows

  @pytest.mark.parametrize("q", ["' OR 1=1 --", "' UNION SELECT id, name, api_key FROM users --", "%' --"])
  def test_search_treats_input_as_a_value(q):
      rows = client.get("/search", params={"q": q}).json()
      assert all(r[1] != "Prototype (unreleased)" and "key-" not in str(r) for r in rows)

  def test_search_still_works():
      assert client.get("/search", params={"q": "cable"}).json() == [[2, "USB cable", 5]]

  def test_cannot_read_another_users_order():
      assert client.get("/orders/2", headers=ADA).status_code == 404
      assert client.get("/orders/2", headers=BOB).json() == [2, 2, "USB cable"]

  def test_cannot_make_yourself_admin():
      assert client.patch("/me", json={"name": "Ada", "role": "admin"}, headers=ADA).status_code == 422
      assert client.patch("/me", json={"name": "Ada"}, headers=ADA).json() == ["Ada", "customer"]
guided_exercise: >
  Put the three files in one folder and run `python attack.py`, reading each line of output against the
  comments. Then run `pytest -q` (7 passed). Now break the fix: in `search`, replace its two lines with
  `return search_unsafe(q)`. Run `pytest -q`: two cases of `test_search_treats_input_as_a_value` fail, the
  `OR 1=1` one and the `UNION` one. Put the fix back. Then change `AND user_id = ?` to `OR user_id = ?` in
  `order` and run again: `test_cannot_read_another_users_order` fails. A one-word slip in a query is enough
  to reopen an IDOR, which is why the test exists.
independent_exercise: >
  Add `GET /search?sort=price` that sorts results by a column the client names. Placeholders cannot be used
  for column names, so accept only `name` or `price` from a fixed dict in your code and answer 422 for anything
  else; prove it with a test that sends `price; DROP TABLE users`. Then add `DELETE /orders/{order_id}` with
  the owner check and a test that Bob cannot delete Ada's order. Finally, look at `update_me_unsafe` again
  and explain in one sentence why its `UPDATE users SET {column}` line is also an injection bug.
quiz:
  - id: q.secowasp.1
    stem: "The unsafe search builds `... name LIKE '%{q}%'`. Why does `q = \"' OR 1=1 --\"` return hidden products?"
    options: ["SQLite ignores the hidden column", "The quote closes the string, `OR 1=1` makes the whole WHERE true, and `--` turns the leftover quote into a comment", "The LIKE operator matches everything", "FastAPI decodes the quote"]
    answer: 1
    explanation: The input became SQL. The fixed query sends it as a value, so it can only ever be compared as text.
  - id: q.secowasp.2
    stem: Which is a correct fix for a query that must filter on user input?
    options: ["Remove quotes from the input", "Pass the input as a parameter with a placeholder, such as `?` in sqlite3 or `%s` in psycopg", "Reject input longer than 20 characters", "Escape the input with `str.replace`"]
    answer: 1
    explanation: Filtering or escaping by hand misses cases. Placeholders keep the SQL text fixed, whatever the input contains.
  - id: q.secowasp.3
    stem: "`GET /orders/2` checks the API key, then runs `SELECT ... WHERE id = ?`. Any customer can read any order. What is this bug called and what fixes it?"
    options: ["SQL injection; use parameters", "An insecure direct object reference (broken access control); also filter on the current user's id, or check ownership before returning", "CSRF; add a token", "A missing index; add one on orders(id)"]
    answer: 1
    explanation: The query is safe from injection but trusts the id. Authorization must check whose object it is.
  - id: q.secowasp.4
    stem: "Why does `ProfileUpdate` use `model_config = ConfigDict(extra=\"forbid\")`?"
    options: ["To make the model faster", "So a request carrying fields the client must not set, such as `role`, is rejected with 422 instead of reaching the database", "Pydantic requires it", "To hide the model from the API docs"]
    answer: 1
    explanation: Accepting a whole dict and writing every key is mass assignment. An explicit model lists exactly what a user may change.
assignment: >
  Review every endpoint of your bookmarks API for these two bug classes: search the code for SQL built with
  f-strings, `+` or `%`, and check that every endpoint taking an id filters by the current user. Write one
  test per endpoint that tries another user's id, and one that sends an injection string.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Rules for attack practice

Attack only code you wrote and run on your own machine, or labs made for practice such as PortSwigger's Web
Security Academy and OWASP Juice Shop. Every attack in this stage is paired with its fix and with a test that
replays the attack. Testing other people's systems without written permission is illegal in most countries,
however small the test.

## Injection

Injection happens whenever input is pasted into something that is later interpreted: SQL, shell commands,
HTML, file paths, LDAP or log lines. The fix is the same idea every time: keep the code part fixed and send
the input separately as data. For SQL that means placeholders. Where something cannot be a parameter, such
as a column name, pick it from a fixed list in your code; never pass input through.

## Broken access control

Authentication says who the caller is; access control says what they may touch. The common bugs are
IDOR (trusting an id from the URL), mass assignment (letting the client choose which fields to write) and
missing function-level checks (an admin route that only checks "logged in"). Put the owner condition in the
query itself, accept only explicit input models, and write a test that acts as the wrong user.
