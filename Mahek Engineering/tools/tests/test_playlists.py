from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest

from labcontent import load_content
from labcontent.compile import compile_content
from labcontent.playlists import PlaylistError, expand_all, fetch_items, playlist_id_from_url, write_playlist
from labcontent.validate import collect_errors

TITLES = [f"Day {i}" for i in range(1, 135)]  # 134 videos, like CampusX 100 Days of ML
TITLES[9] = "Private video"


class FakeAPI(BaseHTTPRequestHandler):
    seen_keys: list[str] = []

    def do_GET(self) -> None:  # noqa: N802
        FakeAPI.seen_keys.append(self.headers.get("X-Goog-Api-Key", ""))
        q = parse_qs(urlparse(self.path).query)
        if q.get("playlistId") != ["PLGOOD"]:
            self.send_response(404)
            self.end_headers()
            return
        start = int(q.get("pageToken", ["0"])[0])
        page = [{"snippet": {"position": i, "title": TITLES[i], "resourceId": {"videoId": f"vid{i:03d}"}}}
                for i in range(start, min(start + 50, len(TITLES)))]
        body: dict = {"items": page}
        if start + 50 < len(TITLES):
            body["nextPageToken"] = str(start + 50)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def log_message(self, *args: object) -> None:
        pass


@pytest.fixture(scope="module")
def api() -> Iterator[str]:
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), FakeAPI)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


def test_fetches_every_page_in_order(api: str) -> None:
    items = fetch_items("PLGOOD", "secret", api=api)
    assert len(items) == 134
    assert [it["position"] for it in items] == list(range(1, 135))
    assert items[0] == {"position": 1, "video_id": "vid000", "title": "Day 1", "available": True}
    assert items[9]["available"] is False
    assert set(FakeAPI.seen_keys) == {"secret"}  # the key travels in a header, never in the URL


def test_unknown_playlist_raises(api: str) -> None:
    with pytest.raises(PlaylistError, match="HTTP 404"):
        fetch_items("PLMISSING", "k", api=api)


def test_requires_a_key(monkeypatch: pytest.MonkeyPatch, content_dir: Path) -> None:
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)
    with pytest.raises(PlaylistError, match="YOUTUBE_API_KEY"):
        expand_all(content_dir, [])


def test_playlist_id_from_url() -> None:
    assert playlist_id_from_url("https://www.youtube.com/playlist?list=PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH") \
        == "PLKnIA16_Rmvbr7zKYQuBfsVkjoLcJgxHH"


def add_playlist_resource(content_dir: Path) -> dict:
    p = content_dir / "resources.yaml"
    p.write_text(p.read_text() + """  - id: pl
    title: A playlist
    provider: docs
    type: playlist
    url: "https://www.youtube.com/playlist?list=PLGOOD"
    subject: python
    difficulty: beginner
    language: hi
    free_status: free
    free_confirmed: true
    quality_note: Good
    last_verified: 2026-12-02
""")
    return {"id": "pl", "url": "https://www.youtube.com/playlist?list=PLGOOD"}


def test_written_playlist_validates_and_compiles(api: str, content_dir: Path, tmp_path: Path) -> None:
    res = add_playlist_resource(content_dir)
    write_playlist(content_dir, res, fetch_items("PLGOOD", "k", api=api), today=date(2026, 12, 3))
    c = load_content(content_dir)
    assert collect_errors(c) == []
    out = tmp_path / "out"
    compile_content(c, out)
    compiled = json.loads((out / "playlists" / "pl.json").read_text())
    assert compiled["item_count"] == 134 and compiled["items"][133]["position"] == 134
    catalog = json.loads((out / "catalog.json").read_text())
    assert next(r for r in catalog["resources"] if r["id"] == "pl")["items_fetched"] == "2026-12-03"


def test_out_of_order_playlist_file_is_rejected(content_dir: Path) -> None:
    res = add_playlist_resource(content_dir)
    items = [{"position": 1, "video_id": "a", "title": "A", "available": True},
             {"position": 3, "video_id": "b", "title": "B", "available": True}]
    write_playlist(content_dir, res, items)
    assert any("positions must run 1..2" in e for e in collect_errors(load_content(content_dir)))
