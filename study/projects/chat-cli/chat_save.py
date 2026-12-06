"""Week 1 Day 5 — a chat that is saved to chat.json and loaded again next time.

    python chat_save.py           # chat, type 'quit' to stop
    python chat_save.py           # run again: it remembers the last conversation
    python chat_save.py --new     # start fresh (deletes chat.json)
"""
import json
import sys
from pathlib import Path

import anthropic

SAVE_FILE = Path("chat.json")
client = anthropic.Anthropic()


def load_history() -> list[dict]:
    if "--new" in sys.argv:
        SAVE_FILE.unlink(missing_ok=True)
    if not SAVE_FILE.exists():
        return []
    try:
        return json.loads(SAVE_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        print("chat.json is broken; starting a new chat.")
        return []


def save_history(history: list[dict]) -> None:
    SAVE_FILE.write_text(json.dumps(history, indent=2, ensure_ascii=False), encoding="utf-8")


history = load_history()
print(f"Loaded {len(history)} messages from {SAVE_FILE}.")

while True:
    question = input("\nyou> ").strip()
    if question.lower() in {"quit", "exit"}:
        break
    history.append({"role": "user", "content": question})
    reply = client.messages.create(model="claude-opus-5-5", max_tokens=500, messages=history)
    text = "".join(b.text for b in reply.content if b.type == "text")
    print("claude>", text)
    history.append({"role": "assistant", "content": text})
    save_history(history)          # save after every turn, so a crash loses nothing
