from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest
import yaml

from labcontent import load_content
from labcontent.compile import compile_content
from labcontent.links import LinkResult, check_resources, markdown_report, write_status


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        u = urlparse(self.path)
        if u.path == "/ok":
            self._send(200, b"fine")
        elif u.path == "/moved":
            self.send_response(301)
            self.send_header("Location", "/ok")
            self.end_headers()
        elif u.path == "/gone":
            self._send(404, b"")
        elif u.path == "/forbidden":
            self._send(403, b"")
        elif u.path == "/oembed":
            target = parse_qs(u.query)["url"][0]
            if target.endswith("list=GOOD"):
                self._send(200, json.dumps({"author_name": "CampusX", "title": "100 Days"}).encode())
            elif target.endswith("list=OTHER"):
                self._send(200, json.dumps({"author_name": "Someone Else"}).encode())
            else:
                self._send(400, b"Bad Request")
        else:
            self._send(500, b"")

    def _send(self, code: int, body: bytes) -> None:
        self.send_response(code)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args: object) -> None:
        pass


@pytest.fixture(scope="module")
def server() -> Iterator[str]:
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


def test_classifies_every_outcome(server: str) -> None:
    providers = [{"id": "campusx", "name": "CampusX"}, {"id": "x", "name": "X"}]
    yt = "https://www.youtube.com/playlist?list="
    res = [
        {"id": "ok", "url": f"{server}/ok", "type": "doc", "provider": "x"},
        {"id": "moved", "url": f"{server}/moved", "type": "doc", "provider": "x"},
        {"id": "gone", "url": f"{server}/gone", "type": "doc", "provider": "x"},
        {"id": "blocked", "url": f"{server}/forbidden", "type": "doc", "provider": "x"},
        {"id": "pl-good", "url": yt + "GOOD", "type": "playlist", "provider": "campusx"},
        {"id": "pl-fake", "url": yt + "FAKE", "type": "playlist", "provider": "campusx"},
        {"id": "pl-other", "url": yt + "OTHER", "type": "playlist", "provider": "campusx"},
    ]
    by = {r.id: r for r in check_resources(res, providers, oembed=f"{server}/oembed", timeout=5)}
    assert by["ok"].status == "ok"
    assert by["moved"].status == "ok" and by["moved"].final_url.endswith("/ok")
    assert by["gone"].status == "broken"
    assert by["blocked"].status == "blocked"
    assert by["pl-good"].status == "ok"
    assert by["pl-fake"].status == "broken"
    assert by["pl-other"].status == "owner_mismatch"
    report = markdown_report(list(by.values()))
    assert report.startswith("# Link check: 3 of 7 ok")
    assert "`gone` | broken | 404" in report


def test_status_file_moves_last_verified_forward(content_dir: Path, tmp_path: Path) -> None:
    write_status([LinkResult("r1", "https://example.org/a", "ok", 200, "https://example.org/a")],
                 content_dir / "link-status.yaml", today=date(2027, 1, 5))
    data = yaml.safe_load((content_dir / "link-status.yaml").read_text())
    assert data["r1"]["verified"] == date(2027, 1, 5)
    out = tmp_path / "out"
    compile_content(load_content(content_dir), out)
    r = json.loads((out / "catalog.json").read_text())["resources"][0]
    assert r["last_verified"] == "2027-01-05" and r["link_status"] == "ok"


def test_failed_check_keeps_the_last_good_date(content_dir: Path) -> None:
    status = content_dir / "link-status.yaml"
    write_status([LinkResult("r1", "u", "ok", 200, "u")], status, today=date(2027, 1, 5))
    write_status([LinkResult("r1", "u", "broken", 404, "u")], status, today=date(2027, 1, 12))
    data = yaml.safe_load(status.read_text())
    assert data["r1"] == {"checked": date(2027, 1, 12), "status": "broken", "http_status": 404,
                          "verified": date(2027, 1, 5)}
