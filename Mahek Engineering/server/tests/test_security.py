"""M9: security headers, the app's CSP served as a header, and request size limits."""

from __future__ import annotations

from labserver.app import API_CSP, MAX_BODY_BYTES, page_csp

PAGE = """<!doctype html><html><head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; \
connect-src 'self'; object-src 'none'" />
<title>Lab</title></head><body><div id="root"></div></body></html>"""


def built_app(tmp_path):
    (tmp_path / "index.html").write_text(PAGE, encoding="utf-8")
    return tmp_path


def test_api_responses_get_a_lockdown_policy_and_no_caching(client):
    r = client.get("/api/health")
    h = r.headers
    assert h["content-security-policy"] == API_CSP
    assert h["cache-control"] == "no-store"
    assert h["x-frame-options"] == "DENY" and h["x-content-type-options"] == "nosniff"
    assert h["cross-origin-opener-policy"] == "same-origin" and h["cross-origin-resource-policy"] == "same-origin"
    assert "camera=()" in h["permissions-policy"] and h["referrer-policy"] == "same-origin"
    assert "strict-transport-security" not in h      # HSTS only in production, over https


def test_the_page_gets_its_own_csp_as_a_header_plus_frame_ancestors(make_client, tmp_path):
    c = make_client(static_dir=built_app(tmp_path))
    r = c.get("/")
    assert r.status_code == 200
    csp = r.headers["content-security-policy"]
    assert csp == ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; "
                   "object-src 'none'; frame-ancestors 'none'")
    assert "unsafe-eval'" not in csp.replace("wasm-unsafe-eval'", "")
    assert "cache-control" not in r.headers or r.headers["cache-control"] != "no-store"
    assert c.get("/api/health").headers["content-security-policy"] == API_CSP


def test_a_build_without_a_csp_is_refused(tmp_path):
    (tmp_path / "index.html").write_text("<html><head></head></html>", encoding="utf-8")
    try:
        page_csp(str(tmp_path))
    except RuntimeError as exc:
        assert "Content-Security-Policy" in str(exc)
    else:
        raise AssertionError("expected a RuntimeError")
    assert page_csp(None) == API_CSP


def test_hsts_in_production(make_client):
    c = make_client(env="production", public_url="https://lab.example", github_client_id="id",
                    github_client_secret="secret", allowed_github_ids=frozenset({1}), base_url="https://lab.example")
    assert c.get("/api/health").headers["strict-transport-security"] == "max-age=31536000; includeSubDomains"


def test_oversized_malformed_and_chunked_bodies_are_refused_before_parsing(signed_in):
    big = {"Content-Length": str(MAX_BODY_BYTES + 1), "Content-Type": "application/json"}
    r = signed_in.post("/api/sync", content=b"{}", headers=big)
    assert r.status_code == 413 and r.json()["detail"]["code"] == "too_large"
    r = signed_in.post("/api/sync", content=b"{}", headers={"Content-Length": "abc"})
    assert r.status_code == 413
    r = signed_in.post("/api/sync", content=iter([b'{"changes": []}']), headers={"Content-Type": "application/json"})
    assert r.status_code == 411 and r.headers["content-security-policy"] == API_CSP
    assert signed_in.post("/api/sync", json={"changes": []}).status_code == 200
