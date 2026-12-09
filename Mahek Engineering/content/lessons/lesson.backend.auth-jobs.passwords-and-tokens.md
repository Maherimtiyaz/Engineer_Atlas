---
id: lesson.backend.auth-jobs.passwords-and-tokens
title: Password hashing and login tokens
type: text
track: backend
topics: [Authentication, FastAPI]
est_min: 55
objectives:
  - Store passwords as slow, salted Argon2 hashes and check them at login.
  - Issue a signed, expiring JWT from a login endpoint with PyJWT.
  - Turn a bearer token back into the current user with a FastAPI security dependency, and answer 401 when it is missing, forged or expired.
prerequisites: [lesson.backend.fastapi.dependencies-and-testing]
real_world: >
  Almost every API has a login. Leaked databases are common, so passwords must be stored in a form that is
  slow to guess from. After login, clients send a short-lived signed token with each request instead of the
  password, and the server checks the signature without looking anything up.
visual: |
  register:  password ──► Argon2 hash (salted, slow) ──► store only the hash

  login:     POST /token  username + password
               └─ verify(password, stored hash) ── ok ──► JWT = header.payload.signature
                                                            payload: {"sub": "ada", "exp": ...}
                                                            signed with SECRET_KEY

  later:     GET /me   Authorization: Bearer <JWT>
               └─ jwt.decode(token, SECRET_KEY) ── bad / expired / missing ──► 401
                                                └─ ok ──► current user "ada"
visual_alt: >
  Three flows. Register: the password is hashed with salted, slow Argon2 and only the hash is stored. Login:
  POST /token with username and password; the password is verified against the stored hash, and on success
  the server returns a JWT made of header, payload and signature, whose payload holds the username and an
  expiry and which is signed with a secret key. Later requests send the token in an Authorization Bearer
  header; the server decodes and checks it, answering 401 when it is missing, forged or expired, and
  otherwise using the username as the current user.
visual_caption: The password is checked once, at login. After that the signed token proves who the caller is.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read the 'Security' chapter, especially 'OAuth2 with Password (and hashing), Bearer with JWT tokens'."}
  - {resource: owasp-cheat-sheets, role: secondary, note: "Read the 'Password Storage Cheat Sheet'."}
walkthrough: |
  # Install: pip install fastapi pytest httpx2 python-multipart "pyjwt==2.15.1" "pwdlib[argon2]==0.4.2"
  # (python-multipart reads the login form; httpx2 powers TestClient.)

  # auth_app.py
  import os
  from datetime import datetime, timedelta, timezone

  import jwt
  from fastapi import Depends, FastAPI, HTTPException, status
  from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
  from pwdlib import PasswordHash

  SECRET_KEY = os.environ.get("APP_SECRET_KEY", "dev-only-secret-change-me-0123456789abcdef")
  ALGORITHM = "HS256"
  TOKEN_MINUTES = 30

  password_hash = PasswordHash.recommended()        # Argon2id
  DUMMY_HASH = password_hash.hash("dummy-password")  # used when the user does not exist
  users: dict[str, str] = {}                        # username -> password hash

  app = FastAPI()
  oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

  CREDENTIALS_ERROR = HTTPException(
      status_code=status.HTTP_401_UNAUTHORIZED,
      detail="Could not validate credentials.",
      headers={"WWW-Authenticate": "Bearer"},
  )

  @app.post("/register", status_code=201)
  def register(form: OAuth2PasswordRequestForm = Depends()):
      if form.username in users:
          raise HTTPException(status_code=409, detail="Username taken.")
      users[form.username] = password_hash.hash(form.password)   # never store the password
      return {"username": form.username}

  @app.post("/token")
  def login(form: OAuth2PasswordRequestForm = Depends()):
      stored = users.get(form.username)
      # Verify even when the user is missing, so both failures take about the same time.
      ok = password_hash.verify(form.password, stored or DUMMY_HASH)
      if stored is None or not ok:
          raise HTTPException(status_code=401, detail="Wrong username or password.",
                              headers={"WWW-Authenticate": "Bearer"})
      expires = datetime.now(timezone.utc) + timedelta(minutes=TOKEN_MINUTES)
      token = jwt.encode({"sub": form.username, "exp": expires}, SECRET_KEY, algorithm=ALGORITHM)
      return {"access_token": token, "token_type": "bearer"}

  def get_current_username(token: str = Depends(oauth2_scheme)) -> str:
      try:
          payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
      except jwt.InvalidTokenError:        # bad signature, expired, malformed ...
          raise CREDENTIALS_ERROR
      username = payload.get("sub")
      if username not in users:
          raise CREDENTIALS_ERROR
      return username

  @app.get("/me")
  def me(username: str = Depends(get_current_username)):
      return {"username": username}

  # try_it.py   (run with: python try_it.py)
  import base64, json
  from fastapi.testclient import TestClient
  from auth_app import app, users

  client = TestClient(app)
  client.post("/register", data={"username": "ada", "password": "correct horse"})
  print(users["ada"][:30], "...")      # $argon2id$v=19$m=65536,t=3,p=4 ...

  r = client.post("/token", data={"username": "ada", "password": "wrong"})
  print(r.status_code, r.json())       # 401 {'detail': 'Wrong username or password.'}

  token = client.post("/token", data={"username": "ada", "password": "correct horse"}).json()["access_token"]
  payload = token.split(".")[1]
  print(json.loads(base64.urlsafe_b64decode(payload + "==")))
  # {'sub': 'ada', 'exp': 1796806930}   <- your exp differs; anyone holding the token can read this

  print(client.get("/me").status_code, client.get("/me").json())   # 401 {'detail': 'Not authenticated'}
  print(client.get("/me", headers={"Authorization": f"Bearer {token}"}).json())   # {'username': 'ada'}

  # test_auth.py   (run with: pytest -q   ->  5 passed)
  from datetime import datetime, timedelta, timezone

  import jwt
  import pytest
  from fastapi.testclient import TestClient

  from auth_app import ALGORITHM, SECRET_KEY, app, users

  client = TestClient(app)

  @pytest.fixture(autouse=True)
  def one_user():
      users.clear()
      client.post("/register", data={"username": "ada", "password": "correct horse"})

  def test_password_is_hashed():
      assert users["ada"].startswith("$argon2id$") and "correct horse" not in users["ada"]

  def test_login_and_me():
      token = client.post("/token", data={"username": "ada", "password": "correct horse"}).json()["access_token"]
      r = client.get("/me", headers={"Authorization": f"Bearer {token}"})
      assert r.status_code == 200 and r.json() == {"username": "ada"}

  def test_wrong_password_is_401():
      assert client.post("/token", data={"username": "ada", "password": "nope"}).status_code == 401

  def test_expired_token_is_401():
      past = datetime.now(timezone.utc) - timedelta(minutes=1)
      token = jwt.encode({"sub": "ada", "exp": past}, SECRET_KEY, algorithm=ALGORITHM)
      assert client.get("/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401

  def test_token_signed_with_another_key_is_401():
      token = jwt.encode({"sub": "ada"}, "an-attacker-key-that-is-32-bytes-long!", algorithm=ALGORITHM)
      assert client.get("/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
guided_exercise: >
  Put `auth_app.py`, `try_it.py` and `test_auth.py` in one folder, install the packages from the first line,
  then run `python try_it.py` and `pytest -q` (5 passed). Now break the check on purpose: in
  `get_current_username` change the decode line to `jwt.decode(token, options={"verify_signature": False})`
  and run `pytest -q` again. Two tests fail: the forged token and the expired token are both accepted,
  because PyJWT skips the expiry check too when signature checking is turned off. Put the line back.
independent_exercise: >
  Add a `GET /me` test for a token whose `sub` names a user who was never registered (expect 401). Then
  make `/register` reject passwords shorter than 8 characters with a 400 or 422 of your choice, and test
  it. Finally, set `APP_SECRET_KEY` in your shell to a long random value (for example from
  `python -c "import secrets; print(secrets.token_urlsafe(32))"`) and confirm the tests still pass.
quiz:
  - id: q.authjobs.1
    stem: Why hash passwords with Argon2 instead of a single SHA-256?
    options: ["SHA-256 cannot hash text", "Argon2 is deliberately slow and salted, so guessing passwords from a leaked database is very expensive", "Argon2 lets the server decrypt the password later", "SHA-256 hashes are too long to store"]
    answer: 1
    explanation: A fast hash lets an attacker try billions of guesses per second. A slow, salted hash makes each guess costly, and the salt stops one guess working for every user.
  - id: q.authjobs.2
    stem: Hashing "correct horse" twice with `password_hash.hash` gives two different strings. How does login still work?
    options: ["It does not; you must store the first one", "Each hash stores its own random salt and settings, and `verify` re-hashes the attempt with them", "The server keeps the plain password as a backup", "Argon2 ignores the salt when verifying"]
    answer: 1
    explanation: "The stored string holds the algorithm, cost settings and salt (`$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>`), so `verify` can repeat the same computation."
  - id: q.authjobs.3
    stem: 'A client changes `"sub": "ada"` to `"sub": "root"` inside a JWT and sends it. What happens with the code in this lesson?'
    options: ["The server accepts it, because the payload is only base64", "`jwt.decode` raises InvalidTokenError because the signature no longer matches, so the server answers 401", "The server answers 403", "PyJWT re-signs it automatically"]
    answer: 1
    explanation: The signature covers the header and payload. Without the secret key the client cannot make a new valid signature.
  - id: q.authjobs.4
    stem: Which of these is safe to put in a signed JWT payload?
    options: ["The user's password hash", "The user's id and an expiry time", "The server's SECRET_KEY", "The user's card number"]
    answer: 1
    explanation: A signed JWT is readable by anyone who holds it. Put only identifiers and claims such as `exp` in it, never secrets.
assignment: >
  Add sign-up and login to your bookmarks API: hash passwords with pwdlib, issue a 30-minute JWT from
  `POST /token`, and protect every bookmarks endpoint with a `get_current_user` dependency. Read the secret
  key from an environment variable. Write tests for a good login, a wrong password, a missing token and an
  expired token.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Storing passwords

Never store a password, and never encrypt it so it can be recovered. Store a hash made with a slow,
salted algorithm. `PasswordHash.recommended()` from pwdlib uses Argon2id: each hash gets a random salt,
and the stored string carries the salt and cost settings, so `verify(attempt, stored)` can check a login.
When the username does not exist, verify against a dummy hash anyway so the "no such user" answer is not
noticeably faster than the "wrong password" one. Give the same 401 message for both.

## Signed tokens

After a good login the server returns a JWT: `header.payload.signature`, each part base64url-encoded. The
payload holds claims such as `sub` (who) and `exp` (when it expires). The signature is an HMAC of header and
payload with `SECRET_KEY`, so nobody without the key can change a claim. Anyone can *read* the payload,
though: signing gives integrity, not secrecy. Keep the key out of the code (an environment variable), at
least 32 bytes long; PyJWT warns about shorter HMAC keys.

## The security dependency

`OAuth2PasswordBearer(tokenUrl="token")` reads `Authorization: Bearer <token>` and answers 401 by itself
when the header is missing. `get_current_username` decodes the token with an explicit `algorithms=[...]`
list (never trust the algorithm the token names) and turns any `InvalidTokenError`, such as a bad signature
or an expired `exp`, into 401 with a `WWW-Authenticate: Bearer` header. Any endpoint that adds
`Depends(get_current_username)` is now protected.
