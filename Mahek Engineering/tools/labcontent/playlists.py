"""Expand YouTube playlists into their videos, in the playlist's own order (M3).

Uses the official YouTube Data API v3 (`playlistItems.list`). An API key is required: set YOUTUBE_API_KEY.
Results are written to content/playlists/<resource-id>.yaml and compiled for the app. Only public metadata
is stored: position, video ID and title. No video content is downloaded.
"""

from __future__ import annotations

import json
import os
import re
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path
from typing import Any

import yaml

API = "https://www.googleapis.com/youtube/v3"
UNAVAILABLE_TITLES = {"Private video", "Deleted video"}


class PlaylistError(RuntimeError):
    pass


def playlist_id_from_url(url: str) -> str:
    m = re.search(r"[?&]list=([\w-]+)", url)
    if not m:
        raise PlaylistError(f"no playlist id in {url}")
    return m.group(1)


def fetch_items(playlist_id: str, api_key: str, *, api: str = API, timeout: float = 30) -> list[dict[str, Any]]:
    """All items of a playlist in order, following page tokens (50 per page)."""
    items: list[dict[str, Any]] = []
    page: str | None = None
    while True:
        params = {"part": "snippet", "playlistId": playlist_id, "maxResults": "50"}
        if page:
            params["pageToken"] = page
        req = urllib.request.Request(f"{api}/playlistItems?{urllib.parse.urlencode(params)}",
                                     headers={"X-Goog-Api-Key": api_key, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = json.load(resp)
        except urllib.error.HTTPError as exc:
            raise PlaylistError(f"{playlist_id}: YouTube Data API returned HTTP {exc.code}") from exc
        for it in data.get("items", []):
            sn = it.get("snippet", {})
            title = sn.get("title", "")
            items.append({
                "position": int(sn.get("position", len(items))) + 1,  # the API counts from 0; we count from 1
                "video_id": sn.get("resourceId", {}).get("videoId", ""),
                "title": title,
                "available": title not in UNAVAILABLE_TITLES,
            })
        page = data.get("nextPageToken")
        if not page:
            break
    items.sort(key=lambda x: x["position"])
    return items


def write_playlist(content_root: Path | str, resource: dict[str, Any], items: list[dict[str, Any]],
                   today: date | None = None) -> Path:
    out = Path(content_root) / "playlists" / f"{resource['id']}.yaml"
    out.parent.mkdir(parents=True, exist_ok=True)
    doc = {"resource": resource["id"], "playlist_id": playlist_id_from_url(resource["url"]),
           "fetched": today or date.today(), "item_count": len(items), "items": items}
    out.write_text("# Written by `labcontent playlists`. Order is the playlist's own order on the fetch date.\n"
                   + yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=120), encoding="utf-8")
    return out


def expand_all(content_root: Path | str, resources: list[dict[str, Any]], *, only: str | None = None,
               api_key: str | None = None, api: str = API) -> dict[str, int]:
    key = api_key or os.environ.get("YOUTUBE_API_KEY")
    if not key:
        raise PlaylistError("Set YOUTUBE_API_KEY (a YouTube Data API v3 key) to expand playlists.")
    counts = {}
    for r in resources:
        if r.get("type") != "playlist" or (only and r["id"] != only):
            continue
        items = fetch_items(playlist_id_from_url(r["url"]), key, api=api)
        write_playlist(content_root, r, items)
        counts[r["id"]] = len(items)
    return counts
