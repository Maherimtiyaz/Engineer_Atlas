from __future__ import annotations

from dataclasses import replace
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from labserver.config import Settings, from_env


def test_signed_out_session_and_me(client):
    assert client.get("/api/session").json() == {"signed_in": False, "login": None, "github_signin": False,
                                                 "dev_login": True}
    assert client.get("/api/me").status_code == 401


def test_dev_login_and_logout(client):
    r = client.post("/api/auth/dev-login")
    assert r.status_code == 200
    cookie = r.headers["set-cookie"]
    assert "lab_session=" in cookie and "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert client.get("/api/me").json()["login"] == "local-dev"
    assert client.post("/api/auth/logout").status_code == 200
    client.cookies.clear()
    assert client.get("/api/me").status_code == 401


def test_logout_invalidates_the_token_on_the_server(client):
    client.post("/api/auth/dev-login")
    token = client.cookies.get("lab_session")
    client.post("/api/auth/logout")
    client.cookies.set("lab_session", token)
    assert client.get("/api/me").status_code == 401


def test_state_changing_requests_need_the_csrf_header(client):
    del client.headers["X-Lab-CSRF"]
    assert client.post("/api/auth/dev-login").status_code == 403


def test_cross_site_origin_is_refused(client):
    r = client.post("/api/auth/dev-login", headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    assert client.post("/api/auth/dev-login", headers={"Origin": "http://testserver"}).status_code == 200


def test_security_headers(client):
    r = client.get("/api/health")
    assert r.json()["ok"] is True
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["content-security-policy"].startswith("default-src 'none'; frame-ancestors 'none'")
    assert r.headers["cache-control"] == "no-store"


# ---- GitHub sign-in --------------------------------------------------------------------------------

GH = dict(github_client_id="cid", github_client_secret="csecret", allowed_github_ids=frozenset({4242}))


def github_transport(user_id=4242, token_ok=True, seen=None):
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        if request.url.path == "/login/oauth/access_token":
            return httpx.Response(200, json={"access_token": "gho_test"} if token_ok else {"error": "bad_code"})
        if request.url.path == "/user":
            assert request.headers["authorization"] == "Bearer gho_test"
            return httpx.Response(200, json={"id": user_id, "login": "learner"})
        return httpx.Response(404)

    return httpx.MockTransport(handler)


def test_github_login_not_configured(client):
    assert client.get("/api/auth/github/login", follow_redirects=False).status_code == 503


def test_github_login_redirect(make_client):
    c = make_client(**GH)
    r = c.get("/api/auth/github/login", follow_redirects=False)
    assert r.status_code == 302
    url = urlparse(r.headers["location"])
    q = parse_qs(url.query)
    assert url.netloc == "github.com" and q["client_id"] == ["cid"]
    assert q["redirect_uri"] == ["http://testserver/api/auth/github/callback"]
    assert "scope" not in q or q["scope"] == [""]  # no extra permissions: public profile only
    assert c.cookies.get("lab_oauth_state") == q["state"][0]


def _callback(c, state=None, code="abc"):
    r = c.get("/api/auth/github/login", follow_redirects=False)
    sent = parse_qs(urlparse(r.headers["location"]).query)["state"][0]
    return c.get("/api/auth/github/callback", params={"code": code, "state": state or sent}, follow_redirects=False)


def test_github_callback_allowlisted(make_client):
    c = make_client(**GH)
    seen = []
    c.app.state.github_transport = github_transport(seen=seen)
    r = _callback(c)
    assert r.headers["location"] == "http://testserver/#/tutor?signin=ok"
    assert c.get("/api/me").json() == {"login": "learner", "github_id": 4242}
    token_req = seen[0]
    assert b"client_secret=csecret" in token_req.content  # the secret goes only to GitHub, server to server


def test_github_callback_not_allowlisted(make_client):
    c = make_client(**GH)
    c.app.state.github_transport = github_transport(user_id=999)
    r = _callback(c)
    assert r.headers["location"].endswith("signin=denied")
    assert c.get("/api/me").status_code == 401


def test_github_callback_state_mismatch(make_client):
    c = make_client(**GH)
    c.app.state.github_transport = github_transport()
    r = _callback(c, state="forged")
    assert r.headers["location"].endswith("signin=failed")
    assert c.get("/api/me").status_code == 401


def test_github_callback_bad_code(make_client):
    c = make_client(**GH)
    c.app.state.github_transport = github_transport(token_ok=False)
    assert _callback(c).headers["location"].endswith("signin=failed")


def test_production_settings_are_strict():
    with pytest.raises(ValueError, match="https"):
        from_env({"LAB_ENV": "production", "LAB_PUBLIC_URL": "http://lab.example"})
    with pytest.raises(ValueError, match="GITHUB"):
        from_env({"LAB_ENV": "production", "LAB_PUBLIC_URL": "https://lab.example"})
    s = from_env({"LAB_ENV": "production", "LAB_PUBLIC_URL": "https://lab.example", "LAB_GITHUB_CLIENT_ID": "a",
                  "LAB_GITHUB_CLIENT_SECRET": "b", "LAB_ALLOWED_GITHUB_IDS": "1, 2"})
    assert s.allowed_github_ids == {1, 2} and s.secure_cookies and not s.dev_login_enabled


def test_production_has_no_dev_login_and_uses_host_cookie(make_client, settings):
    prod = replace(settings, env="production", public_url="https://testserver", **GH)
    c = make_client(base_url="https://testserver", **{k: getattr(prod, k) for k in ("env", "public_url", *GH)})
    assert c.post("/api/auth/dev-login", headers={"Origin": "https://testserver"}).status_code == 404
    c.app.state.github_transport = github_transport()
    r = _callback(c)
    assert "__Host-lab_session=" in r.headers["set-cookie"] and "Secure" in r.headers["set-cookie"]
    assert isinstance(prod, Settings)
