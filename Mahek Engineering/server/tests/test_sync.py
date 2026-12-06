from __future__ import annotations

from sqlalchemy import text


def push(c, *changes):
    r = c.post("/api/sync", json={"changes": list(changes)})
    assert r.status_code == 200, r.text
    return r.json()["results"]


def note(body, version_seen=0, key="n1"):
    return {"kind": "notes", "key": key, "base_version": version_seen,
            "data": {"id": key, "title": "TCP", "body": body, "updatedAt": "2026-12-05T10:00:00Z", "version": 1}}


def test_sync_requires_sign_in(client):
    assert client.get("/api/sync").status_code == 401
    assert client.post("/api/sync", json={"changes": []}).status_code == 401


def test_push_then_pull(signed_in):
    assert push(signed_in, note("first")) == [{"kind": "notes", "key": "n1", "status": "ok", "version": 1}]
    rec = signed_in.get("/api/sync").json()["records"][0]
    assert rec["data"]["body"] == "first" and rec["version"] == 1 and rec["deleted"] is False


def test_update_from_the_version_seen(signed_in):
    push(signed_in, note("first"))
    assert push(signed_in, note("second", version_seen=1))[0] == {"kind": "notes", "key": "n1", "status": "ok",
                                                                  "version": 2}


def test_conflict_is_listed_not_overwritten(signed_in):
    push(signed_in, note("from laptop"))
    push(signed_in, note("laptop again", version_seen=1))  # server is now at version 2
    result = push(signed_in, note("from phone", version_seen=1))[0]  # the phone last saw version 1
    assert result["status"] == "conflict"
    assert result["server"]["data"]["body"] == "laptop again" and result["server"]["version"] == 2
    assert signed_in.get("/api/sync").json()["records"][0]["data"]["body"] == "laptop again"
    # "Keep mine": push again from the server's version.
    assert push(signed_in, note("from phone", version_seen=2))[0]["status"] == "ok"
    assert signed_in.get("/api/sync").json()["records"][0]["data"]["body"] == "from phone"


def test_same_data_from_an_old_version_is_not_a_conflict(signed_in):
    push(signed_in, note("same"))
    push(signed_in, note("other", version_seen=1))
    push(signed_in, note("same", version_seen=2))
    assert push(signed_in, note("same", version_seen=1))[0] == {"kind": "notes", "key": "n1", "status": "ok",
                                                                "version": 3}


def test_delete_leaves_a_tombstone(signed_in):
    push(signed_in, {"kind": "saved", "key": "r1", "base_version": 0, "data": {"resourceId": "r1"}})
    assert push(signed_in, {"kind": "saved", "key": "r1", "base_version": 1, "data": None})[0]["version"] == 2
    rec = signed_in.get("/api/sync").json()["records"][0]
    assert rec["deleted"] is True and rec["data"] is None


def test_rejects_unknown_kinds_and_large_records(signed_in):
    r = signed_in.post("/api/sync", json={"changes": [{"kind": "users", "key": "x", "base_version": 0, "data": {}}]})
    assert r.status_code == 422
    big = {"kind": "notes", "key": "big", "base_version": 0, "data": {"body": "x" * 70_000}}
    assert signed_in.post("/api/sync", json={"changes": [big]}).status_code == 413
    too_many = [note("x", key=f"k{i}") for i in range(501)]
    assert signed_in.post("/api/sync", json={"changes": too_many}).status_code == 422


def test_learners_cannot_see_each_other(make_client, engine):
    a = make_client()
    a.post("/api/auth/dev-login")
    push(a, note("a's note"))
    with engine.begin() as c:  # a second account, signed in through a session row of its own
        c.execute(text("INSERT INTO users (github_id, login) VALUES (77, 'other')"))
        c.execute(text("INSERT INTO sessions (token_hash, user_id, expires_at) SELECT "
                       "encode(sha256('tok-b'::bytea), 'hex'), id, now() + interval '1 day' FROM users "
                       "WHERE github_id = 77"))
    b = make_client()
    b.cookies.set("lab_session", "tok-b")
    assert b.get("/api/me").json()["login"] == "other"
    assert b.get("/api/sync").json()["records"] == []
    assert push(b, note("b's note"))[0]["version"] == 1  # same key, separate record
    assert a.get("/api/sync").json()["records"][0]["data"]["body"] == "a's note"


def test_expired_session_is_refused(signed_in, engine):
    with engine.begin() as c:
        c.execute(text("UPDATE sessions SET expires_at = now() - interval '1 minute'"))
    assert signed_in.get("/api/me").status_code == 401


def test_export_and_delete(signed_in, engine):
    push(signed_in, note("keep a copy"))
    with engine.begin() as c:
        c.execute(text("INSERT INTO monthly_spend (month, cost_usd, calls) VALUES ('2026-12', 0.5, 3)"))
    exp = signed_in.get("/api/me/export").json()
    assert exp["format"] == "mahek-lab-server-export" and exp["user"]["login"] == "local-dev"
    assert exp["records"][0]["data"]["body"] == "keep a copy"
    assert signed_in.request("DELETE", "/api/me", json={"confirm": "yes"}).status_code == 422
    r = signed_in.request("DELETE", "/api/me", json={"confirm": "delete my data"})
    assert r.status_code == 200 and r.json() == {"deleted": True}
    assert signed_in.get("/api/me").status_code == 401
    with engine.begin() as c:
        for table in ("users", "sessions", "records", "tutor_turns", "hint_states"):
            assert c.execute(text(f"SELECT count(*) FROM {table}")).scalar() == 0, table
        # The server-wide budget ledger is not personal data and must survive, or deleting the account
        # would reset the monthly cap.
        assert c.execute(text("SELECT calls FROM monthly_spend")).scalar() == 3


def test_project_attempts_sync(signed_in):
    change = {"kind": "projectAttempts", "key": "project.backend.bookmarks-api", "base_version": 0,
              "data": {"projectId": "project.backend.bookmarks-api", "status": "complete", "scores": {"r1": "Meets"}}}
    r = signed_in.post("/api/sync", json={"changes": [change]})
    assert r.status_code == 200, r.text
    assert r.json()["results"][0]["status"] == "ok"
