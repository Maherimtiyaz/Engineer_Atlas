"""Link checker for resources (M3; run weekly in CI).

- Ordinary URLs: GET with redirects. 2xx/3xx = ok. 404/410 = broken. 401/403/429 = blocked (the site refuses
  automated requests; a person checks it). Other errors = error.
- YouTube playlists: the official oEmbed endpoint. It answers only for playlists that exist, and returns the
  channel name, which must match the resource's provider.

Results go to `content/link-status.yaml`; the compiler uses its dates as `last_verified`.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from datetime import date
from pathlib import Path
from typing import Any

import yaml

USER_AGENT = "mahek-lab-link-check/1.0 (+https://github.com/Maherimtiyaz/Engineer_Atlas)"
OEMBED = "https://www.youtube.com/oembed"


@dataclass
class LinkResult:
    id: str
    url: str
    status: str  # ok | broken | blocked | error | owner_mismatch
    http_status: int | None
    final_url: str | None
    detail: str = ""


def _get(url: str, timeout: float) -> tuple[int, str, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Language": "en"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.geturl(), resp.read(200_000)
    except urllib.error.HTTPError as exc:
        return exc.code, url, b""


def check_url(rid: str, url: str, timeout: float = 20) -> LinkResult:
    try:
        code, final, _ = _get(url, timeout)
    except Exception as exc:  # network failure, DNS, TLS, timeout
        return LinkResult(rid, url, "error", None, None, type(exc).__name__)
    if code < 400:
        return LinkResult(rid, url, "ok", code, final)
    if code in (404, 410):
        return LinkResult(rid, url, "broken", code, final)
    if code in (401, 403, 429):
        return LinkResult(rid, url, "blocked", code, final, "site refused an automated check")
    return LinkResult(rid, url, "error", code, final)


def check_playlist(rid: str, url: str, expected_owner: str, oembed: str = OEMBED, timeout: float = 20) -> LinkResult:
    q = urllib.parse.urlencode({"url": url, "format": "json"})
    try:
        code, _, body = _get(f"{oembed}?{q}", timeout)
    except Exception as exc:
        return LinkResult(rid, url, "error", None, None, type(exc).__name__)
    if code != 200:
        return LinkResult(rid, url, "broken" if code in (400, 401, 403, 404) else "error", code, None,
                          "oEmbed did not recognise the playlist")
    try:
        owner = json.loads(body).get("author_name", "")
    except ValueError:
        return LinkResult(rid, url, "error", code, None, "oEmbed returned invalid JSON")
    if owner != expected_owner:
        return LinkResult(rid, url, "owner_mismatch", code, None, f"owner is '{owner}', expected '{expected_owner}'")
    return LinkResult(rid, url, "ok", code, url, f"owner {owner}")


def check_resources(resources: list[dict[str, Any]], providers: list[dict[str, Any]], *, oembed: str = OEMBED,
                    workers: int = 8, timeout: float = 20) -> list[LinkResult]:
    names = {p["id"]: p["name"] for p in providers}

    def one(r: dict[str, Any]) -> LinkResult:
        if r.get("type") == "playlist" and "youtube.com/playlist" in r["url"]:
            return check_playlist(r["id"], r["url"], names.get(r["provider"], ""), oembed, timeout)
        return check_url(r["id"], r["url"], timeout)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(one, resources))


def write_status(results: list[LinkResult], path: Path | str, today: date | None = None) -> None:
    """Merge results into link-status.yaml. `checked` is always updated; `verified` only when ok."""
    today = today or date.today()
    path = Path(path)
    data: dict[str, Any] = yaml.safe_load(path.read_text()) if path.exists() else {}
    data = data or {}
    for r in results:
        prev = data.get(r.id) or {}
        entry = {"checked": today, "status": r.status, "http_status": r.http_status}
        entry["verified"] = today if r.status == "ok" else prev.get("verified")
        if r.final_url and r.final_url != r.url:
            entry["final_url"] = r.final_url
        if r.detail:
            entry["detail"] = r.detail
        data[r.id] = entry
    header = "# Written by `labcontent check-links --update`. Do not edit by hand.\n"
    path.write_text(header + yaml.safe_dump(dict(sorted(data.items())), sort_keys=False, width=120), encoding="utf-8")


def markdown_report(results: list[LinkResult]) -> str:
    bad = [r for r in results if r.status != "ok"]
    lines = [f"# Link check: {len(results) - len(bad)} of {len(results)} ok", ""]
    if not bad:
        return "\n".join(lines + ["Every resource link is reachable."]) + "\n"
    lines += ["| Resource | Status | HTTP | Detail | URL |", "|---|---|---|---|---|"]
    for r in sorted(bad, key=lambda x: (x.status, x.id)):
        lines.append(f"| `{r.id}` | {r.status} | {r.http_status or ''} | {r.detail} | {r.url} |")
    return "\n".join(lines) + "\n"


def as_json(results: list[LinkResult]) -> str:
    return json.dumps([asdict(r) for r in results], indent=1)
