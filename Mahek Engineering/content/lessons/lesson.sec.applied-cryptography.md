---
id: lesson.sec.applied-cryptography
title: Applied cryptography for engineers
type: text
track: backend
topics: [Web security, OWASP Top 10]
est_min: 65
objectives:
  - Choose correctly between a hash, an HMAC and authenticated encryption, by what each one protects against.
  - Encrypt database fields with AES-256-GCM from the cryptography package, binding each ciphertext to its row with associated data.
  - Rotate keys without downtime using key ids, and know when an old key can be retired; use Fernet and MultiFernet when you need less control.
  - Verify signed webhooks with a timestamp and a constant-time comparison, load keys from the environment and fail closed.
  - Recognise the mistakes that break real systems, such as unauthenticated encryption and nonce reuse, and prove the fixes with tests.
prerequisites: [lesson.backend.auth-jobs.passwords-and-tokens, lesson.sec.threat-model-system]
real_world: >
  "Cryptographic failures" is a whole OWASP Top 10 category, and almost none of it is broken mathematics. It
  is the wrong tool (a plain hash where a keyed MAC was needed), the right tool used wrongly (a reused nonce,
  encryption without an integrity check, == on a signature), or keys handled badly (in the source code, never
  rotated, retired before the data was re-encrypted). Engineers do not invent algorithms; they choose a
  vetted one, wrap it in a small, tested module, and make key handling boring.
visual: |
  WHAT DO YOU NEED?                      TOOL                    KEY?    HIDES DATA?  DETECTS CHANGES?
  a fingerprint, a cache key            SHA-256                 no      no           only accidents
  "this came from someone with the key" HMAC-SHA256             yes     no           yes
  a secret that must be read back       AES-GCM / Fernet (AEAD) yes     yes          yes
  a password to check, never read back  Argon2 (earlier lesson) salt    -            -

  stored field = [len][key id][12-byte nonce][ciphertext + 16-byte tag]
                       │           │                       └ AAD "users.tax_id:42" is checked, not stored
                       │           └ random, never reused with the same key
                       └ lets old rows decrypt while new rows use the new key

  rotation:  add k2 ─► make k2 active ─► re-encrypt rows with k1 ─► count k1 rows = 0 ─► remove k1
visual_alt: >
  A table of four needs and the matching tool. A fingerprint or cache key: SHA-256, no key, does not hide
  data, detects only accidental changes. Proof that a message came from someone with the key: HMAC-SHA256,
  keyed, does not hide data, detects changes. A secret that must be read back: AES-GCM or Fernet, which are
  authenticated encryption, keyed, hide data and detect changes. A password to check but never read back:
  Argon2 from the earlier lesson, salted. Below, the layout of a stored field: a length byte, the key id, a
  random 12-byte nonce that is never reused with the same key, and the ciphertext with a 16-byte tag. The
  associated data, such as the table, column and row id, is checked but not stored. Last, the rotation
  steps: add the new key, make it active, re-encrypt rows still on the old key, confirm none remain, then
  remove the old key.
visual_caption: Pick the tool by the question it answers, put the key id in the data, and rotate in steps.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Cryptographic Storage Cheat Sheet', then the 'Key Management Cheat Sheet' and the 'Secrets Management Cheat Sheet'."}
  - {resource: owasp-top-ten, role: secondary, note: "Read the 'Cryptographic Failures' category and match each listed weakness to a mistake in this lesson."}
  - {resource: missing-semester, role: secondary, note: "The 'Security and Cryptography' lecture explains hashes, key derivation and symmetric encryption without the maths."}
walkthrough: |
  # vault.py    pip install "cryptography==51.0.1" pytest
  import base64
  import hashlib
  import hmac
  import json
  import os

  from cryptography.hazmat.primitives.ciphers.aead import AESGCM


  class KeyRing:
      """AES-256-GCM field encryption with key ids, so keys can be rotated without downtime.
      Stored blob = 1 byte id length | key id | 12-byte random nonce | ciphertext with 16-byte tag."""

      def __init__(self, keys: dict[str, bytes], active: str):
          if active not in keys or any(len(k) != 32 for k in keys.values()):
              raise ValueError("need 32-byte keys and an active key id that exists")
          self._keys, self.active = dict(keys), active

      @classmethod
      def from_env(cls, var: str = "FIELD_KEYS") -> "KeyRing":
          raw = os.environ.get(var)
          if not raw:                                   # fail closed: never fall back to a default key
              raise RuntimeError(f"{var} is not set")
          cfg = json.loads(raw)
          return cls({kid: base64.b64decode(k) for kid, k in cfg["keys"].items()}, cfg["active"])

      def __repr__(self) -> str:                        # so a stray print or traceback shows no key bytes
          return f"KeyRing(active={self.active!r}, ids={sorted(self._keys)})"

      def encrypt(self, plaintext: bytes, context: bytes) -> bytes:
          kid, nonce = self.active.encode(), os.urandom(12)
          sealed = AESGCM(self._keys[self.active]).encrypt(nonce, plaintext, context)
          return bytes([len(kid)]) + kid + nonce + sealed

      def _split(self, blob: bytes) -> tuple[str, bytes, bytes]:
          n = blob[0]
          return blob[1:1 + n].decode(), blob[1 + n:13 + n], blob[13 + n:]

      def decrypt(self, blob: bytes, context: bytes) -> bytes:
          kid, nonce, sealed = self._split(blob)
          if kid not in self._keys:
              raise KeyError(f"unknown key id {kid!r}")
          return AESGCM(self._keys[kid]).decrypt(nonce, sealed, context)   # raises InvalidTag if altered

      def needs_rotation(self, blob: bytes) -> bool:
          return self._split(blob)[0] != self.active

      def rotate(self, blob: bytes, context: bytes) -> bytes:
          return self.encrypt(self.decrypt(blob, context), context) if self.needs_rotation(blob) else blob


  def sign_webhook(secret: bytes, body: bytes, ts: int) -> str:
      mac = hmac.new(secret, str(ts).encode() + b"." + body, hashlib.sha256).hexdigest()
      return f"t={ts},v1={mac}"


  def verify_webhook(secret: bytes, body: bytes, header: str, now: int, tolerance: int = 300) -> None:
      """Raise ValueError unless the header is a valid signature made within `tolerance` seconds."""
      try:
          parts = dict(p.split("=", 1) for p in header.split(","))
          ts, given = int(parts["t"]), parts["v1"]
      except (KeyError, ValueError):
          raise ValueError("malformed signature header") from None
      if abs(now - ts) > tolerance:                     # a captured request cannot be replayed next week
          raise ValueError("timestamp outside tolerance")
      expected = sign_webhook(secret, body, ts).split("v1=")[1]
      if not hmac.compare_digest(expected, given):      # constant time, unlike ==
          raise ValueError("bad signature")

  # demo.py    hashing vs HMAC vs encryption, then two classic mistakes shown on our own data
  import hashlib
  import hmac
  import os

  from cryptography.exceptions import InvalidTag
  from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
  from cryptography.hazmat.primitives.ciphers.aead import AESGCM

  from vault import KeyRing

  msg = b"refund=0100;to=alice"
  print("sha256 :", hashlib.sha256(msg).hexdigest()[:16], "<- anyone can recompute it after changing msg")
  key = os.urandom(32)
  print("hmac   :", hmac.new(key, msg, hashlib.sha256).hexdigest()[:16], "<- needs the key; msg still readable")
  ring = KeyRing({"k1": key}, active="k1")
  blob = ring.encrypt(msg, context=b"refunds:7")
  print("aes-gcm:", len(msg), "bytes ->", len(blob), "bytes, hidden and tamper-evident")

  # Mistake 1: encryption without authentication (AES-CTR). Flip bits without knowing the key.
  nonce = os.urandom(16)
  ctr = Cipher(algorithms.AES(key), modes.CTR(nonce)).encryptor().update(msg)
  forged = bytearray(ctr)
  forged[7] ^= ord("0") ^ ord("9")                      # turn "0100" into "9100"
  plain = Cipher(algorithms.AES(key), modes.CTR(nonce)).decryptor().update(bytes(forged))
  print("CTR forged decrypts to:", plain)
  bad = bytearray(blob)
  bad[-20] ^= 1
  try:
      ring.decrypt(bytes(bad), context=b"refunds:7")
  except InvalidTag:
      print("GCM forged: InvalidTag, refused")

  # Mistake 2: reusing a GCM nonce. XOR of two ciphertexts = XOR of the two plaintexts.
  aes, n = AESGCM(key), os.urandom(12)
  c1 = aes.encrypt(n, b"salary=055000", None)
  c2 = aes.encrypt(n, b"salary=121000", None)          # same key AND same nonce: the bug
  known = b"salary=055000"                             # the attacker knows or guesses one message
  recovered = bytes(a ^ b ^ k for a, b, k in zip(c1, c2, known))
  print("nonce reuse recovers:", recovered)

  # Key rotation: add k2, make it active, re-encrypt old rows in the background, then retire k1.
  ring2 = KeyRing({"k1": key, "k2": os.urandom(32)}, active="k2")
  print("old row readable:", ring2.decrypt(blob, b"refunds:7") == msg, "| needs rotation:", ring2.needs_rotation(blob))
  print(ring2)

  # test_vault.py    pytest -q
  import base64
  import json
  import os

  import pytest
  from cryptography.exceptions import InvalidTag
  from cryptography.fernet import Fernet, InvalidToken, MultiFernet

  from vault import KeyRing, sign_webhook, verify_webhook

  K1, K2 = os.urandom(32), os.urandom(32)
  CTX = b"users.tax_id:42"                       # table, column and row id: the ciphertext's address


  def test_round_trip_and_random_nonces():
      ring = KeyRing({"k1": K1}, "k1")
      a, b = ring.encrypt(b"AB-123", CTX), ring.encrypt(b"AB-123", CTX)
      assert a != b                              # equal values do not give equal ciphertexts
      assert ring.decrypt(a, CTX) == ring.decrypt(b, CTX) == b"AB-123"


  def test_any_changed_byte_is_detected():
      ring = KeyRing({"k1": K1}, "k1")
      blob = ring.encrypt(b"AB-123", CTX)
      for i in range(3, len(blob)):              # every nonce, ciphertext and tag byte
          bad = bytearray(blob)
          bad[i] ^= 1
          with pytest.raises(InvalidTag):
              ring.decrypt(bytes(bad), CTX)


  def test_a_ciphertext_copied_to_another_row_is_refused():
      ring = KeyRing({"k1": K1}, "k1")
      alices = ring.encrypt(b"AB-123", b"users.tax_id:42")
      with pytest.raises(InvalidTag):
          ring.decrypt(alices, b"users.tax_id:43")


  def test_rotation_keeps_old_rows_readable_until_they_are_re_encrypted():
      old = KeyRing({"k1": K1}, "k1").encrypt(b"AB-123", CTX)
      ring = KeyRing({"k1": K1, "k2": K2}, "k2")
      assert ring.needs_rotation(old) and ring.decrypt(old, CTX) == b"AB-123"
      new = ring.rotate(old, CTX)
      assert not ring.needs_rotation(new) and ring.rotate(new, CTX) == new
      retired = KeyRing({"k2": K2}, "k2")        # k1 removed: only safe after every row was rotated
      assert retired.decrypt(new, CTX) == b"AB-123"
      with pytest.raises(KeyError):
          retired.decrypt(old, CTX)


  def test_keys_come_from_the_environment_and_fail_closed(monkeypatch):
      monkeypatch.delenv("FIELD_KEYS", raising=False)
      with pytest.raises(RuntimeError):
          KeyRing.from_env()
      cfg = {"active": "k1", "keys": {"k1": base64.b64encode(K1).decode()}}
      monkeypatch.setenv("FIELD_KEYS", json.dumps(cfg))
      ring = KeyRing.from_env()
      assert base64.b64encode(K1).decode() not in repr(ring) and K1.hex() not in repr(ring)
      with pytest.raises(ValueError):
          KeyRing({"k1": b"short"}, "k1")


  def test_webhook_signatures():
      secret, body, now = b"whsec-test", b'{"event_id": "evt_1"}', 1_800_000_000
      header = sign_webhook(secret, body, now - 10)
      verify_webhook(secret, body, header, now)                     # fresh and intact: no exception
      for bad_body, bad_header, when in [
          (body + b" ", header, now),                               # body changed
          (body, header.replace("t=", "t=1"), now),                 # timestamp changed
          (body, header, now + 3600),                               # replayed an hour later
          (body, "v1=abc", now),                                    # malformed
          (body, sign_webhook(b"other-secret", body, now), now),    # wrong key
      ]:
          with pytest.raises(ValueError):
              verify_webhook(secret, bad_body, bad_header, when)


  def test_fernet_multifernet_rotation():
      old, new = Fernet(Fernet.generate_key()), Fernet(Fernet.generate_key())
      token = old.encrypt(b"AB-123")
      both = MultiFernet([new, old])             # encrypts with the first key, decrypts with any
      rotated = both.rotate(token)
      assert new.decrypt(rotated) == b"AB-123"
      with pytest.raises(InvalidToken):
          old.decrypt(rotated)

  # $ python demo.py
  # sha256 : bf2d81baae8114b0 <- anyone can recompute it after changing msg
  # hmac   : 28b9fee98205cc46 <- needs the key; msg still readable   (differs every run: the key is random)
  # aes-gcm: 20 bytes -> 51 bytes, hidden and tamper-evident
  # CTR forged decrypts to: b'refund=9100;to=alice'
  # GCM forged: InvalidTag, refused
  # nonce reuse recovers: b'salary=121000'
  # old row readable: True | needs rotation: True
  # KeyRing(active='k2', ids=['k1', 'k2'])
  # $ pytest -q
  # 7 passed in 0.02s        (the time varies by machine)
guided_exercise: >
  Put the three files in one folder, install the pinned `cryptography` and pytest, and run `python demo.py`
  and `pytest -q`. The SHA-256 line is the same everywhere; the HMAC line changes every run, because the key
  is random. Read the two mistakes closely: with AES-CTR the forged ciphertext decrypts to "refund=9100"
  with no error, so the code would act on it; the same one-bit change to the GCM blob raises `InvalidTag`.
  With a reused nonce, knowing one salary reveals the other without the key. Now break `vault.py` on
  purpose and run `pytest -q` after each change, undoing each one before the next. (1) Replace
  `os.urandom(12)` in `encrypt` with `b"\x00" * 12`: `test_round_trip_and_random_nonces` fails, because equal
  values now give equal ciphertexts (and every row shares a nonce). (2) Pass `None` instead of `context` to
  both `AESGCM(...).encrypt` and `.decrypt`: `test_a_ciphertext_copied_to_another_row_is_refused` fails,
  because a ciphertext can now be copied into another user's row. (3) Replace the `abs(now - ts) >
  tolerance` check with `False`: the replay case in `test_webhook_signatures` is accepted and the test
  fails.
independent_exercise: >
  Write `rotate_all(rows, ring, batch=100)` for a table of `(id, blob)` rows that re-encrypts only rows that
  need rotation, in batches, and returns how many rows are still on an old key. Make it safe to stop and run
  again (it must never encrypt a row twice under different nonces in one pass and lose the first write), and
  test that after it finishes, a ring with only the new key decrypts every row. Then add a replay guard to
  the webhook: remember event ids for longer than the tolerance window and refuse a repeated id, with a
  test that sends the same signed request twice.
quiz:
  - id: q.secadv.5
    stem: A service stores `sha256(user_id + ":" + role)` next to each session to detect if someone edits the role. Why does this not work?
    options: ["SHA-256 is too slow", "Anyone who changes the role can compute the new SHA-256 too; detecting deliberate changes needs a key, as in an HMAC", "SHA-256 cannot hash colons", "The hash is too long to store"]
    answer: 1
    explanation: A plain hash has no secret, so it only catches accidental corruption. An HMAC (or a signed token) needs the server's key to produce.
  - id: q.secadv.6
    stem: Why does the field encryption pass "users.tax_id:42" as associated data?
    options: ["It makes the ciphertext shorter", "It is required by AES", "It encrypts the row id too", "It binds the ciphertext to that row, so a copy pasted into row 43 fails to decrypt instead of showing user 42's value as user 43's"]
    answer: 3
    explanation: Associated data is authenticated but not encrypted or stored. The tag check fails if it differs at decryption.
  - id: q.secadv.7
    stem: You made k2 the active key last week. When is it safe to delete k1 from the key ring?
    options: ["When a count shows no stored value still uses key id k1, including backups you may restore", "Immediately, because new writes use k2", "Never, keys must be kept forever", "After one week, whatever the data"]
    answer: 0
    explanation: Deleting a key that still protects data destroys that data. Re-encrypt first, check the count, and remember backups.
  - id: q.secadv.8
    stem: A teammate encrypts with AES-GCM using a counter that resets to 0 whenever the service restarts. What is wrong?
    options: ["Nothing, counters are a valid nonce", "AES-GCM needs a 32-byte nonce", "After a restart, the same nonce is reused with the same key, which leaks the XOR of plaintexts and can let an attacker forge messages", "Counters make encryption slower"]
    answer: 2
    explanation: A nonce must never repeat under one key. A counter that resets breaks that; a random 12-byte nonce per message avoids the shared state.
assignment: >
  Find every secret your capstone app stores or receives (API keys, tokens, personal data fields, webhook
  secrets). For each, write which tool protects it (hash, HMAC, AEAD or Argon2) and where its key lives.
  Move any key out of the source code into the environment or a secret manager with a fail-closed loader,
  encrypt one sensitive field with the key ring, and add the rotation and tamper tests.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Hash, HMAC or encryption

A hash such as SHA-256 is a public function: anyone can compute it, so it detects accidents, not attackers.
An HMAC mixes in a secret key, so only key holders can produce a valid tag; use it to sign webhooks,
cookies and audit fields, and compare tags with `hmac.compare_digest`. Encryption hides data that must be
read back. Always use authenticated encryption (AES-GCM, ChaCha20-Poly1305 or Fernet), which also detects
any change. Passwords are different again: store a slow, salted Argon2 hash, never a reversible ciphertext.

## Keys are the hard part

Generate keys with `os.urandom` or the library, never from a password or a string in the code. Load them
from the environment or a secret manager at start-up and refuse to start without them. Put a key id in
every stored value so rotation is a routine job: add the new key, make it active, re-encrypt in the
background, count what is left, then retire the old key. For keys that protect a lot of data, a key
management service can hold a master key that encrypts your data keys, so the master never leaves it.

## Mistakes that keep happening

Encryption without authentication lets an attacker flip bits in data they cannot read. Reusing a nonce
with AES-GCM leaks plaintext and lets an attacker forge messages. Comparing signatures with `==` can leak
timing. A webhook signature without a timestamp can be replayed forever. Each of these has a short test
that fails when the mistake comes back, and those tests are worth more than a comment saying "be careful".
