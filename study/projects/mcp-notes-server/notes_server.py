"""My first MCP server: a tiny study-notes store an AI assistant can use."""
import json
import logging
from datetime import date
from pathlib import Path

from mcp.server import MCPServer

logging.basicConfig(level=logging.INFO)          # logs go to stderr, never stdout
log = logging.getLogger(__name__)

NOTES_FILE = Path(__file__).with_name("notes.json")
mcp = MCPServer("study-notes")


def _load() -> list[dict]:
    return json.loads(NOTES_FILE.read_text()) if NOTES_FILE.exists() else []


def _save(notes: list[dict]) -> None:
    NOTES_FILE.write_text(json.dumps(notes, indent=2, ensure_ascii=False))


@mcp.tool()
def add_note(topic: str, text: str) -> str:
    """Save a study note.

    Args:
        topic: Short topic name, e.g. "MCP" or "Six pillars of iman"
        text: The note itself
    """
    notes = _load()
    notes.append({"id": len(notes) + 1, "date": date.today().isoformat(), "topic": topic, "text": text})
    _save(notes)
    log.info("saved note %d", len(notes))
    return f"Saved note #{len(notes)} under '{topic}'."


@mcp.tool()
def search_notes(query: str) -> str:
    """Find notes whose topic or text contains the query (case-insensitive)."""
    q = query.lower()
    hits = [n for n in _load() if q in n["topic"].lower() or q in n["text"].lower()]
    if not hits:
        return "No notes found."
    return "\n".join(f"#{n['id']} [{n['date']}] {n['topic']}: {n['text']}" for n in hits)


@mcp.tool()
def list_topics() -> list[str]:
    """List every topic that has at least one note."""
    return sorted({n["topic"] for n in _load()})


if __name__ == "__main__":
    mcp.run(transport="stdio")
