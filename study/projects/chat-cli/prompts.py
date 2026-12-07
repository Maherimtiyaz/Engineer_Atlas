"""Week 1 Day 6 — prompting basics: vague vs clear, and roles (prompt tutorial ch. 1-3).

    python prompts.py
Each pair sends the same task twice. Read both answers and note what changed.
"""
import anthropic

client = anthropic.Anthropic()
MODEL = "claude-opus-5-5"


def ask(label: str, prompt: str, system: str | None = None) -> None:
    params = {"model": MODEL, "max_tokens": 300, "messages": [{"role": "user", "content": prompt}]}
    if system:
        params["system"] = system           # the role lives in the system prompt
    reply = client.messages.create(**params)
    text = "".join(b.text for b in reply.content if b.type == "text")
    print(f"\n== {label}\n{text.strip()}\n   [tokens out: {reply.usage.output_tokens}]")


# 1. Vague vs clear: say exactly what you want, how long, and in what form
ask("1a. vague", "Tell me about database indexes.")
ask("1b. clear", "Explain database indexes to a beginner backend developer in exactly 3 bullet "
                 "points, each under 20 words. No introduction, no conclusion.")

# 2. Same question, no role vs a role
code = "def get_user(id):\n    return db.execute(f\"SELECT * FROM users WHERE id = {id}\")"
ask("2a. no role", f"What do you think of this code?\n\n{code}")
ask("2b. role", f"What do you think of this code?\n\n{code}",
    system="You are a strict senior backend reviewer. Point out security problems first, "
           "then give the fixed code.")

# 3. Your turn: write one vague prompt and one clear prompt for a task of your own.
