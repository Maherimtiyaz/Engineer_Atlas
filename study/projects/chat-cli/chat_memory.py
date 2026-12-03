"""Week 1 Day 2 — a chat that remembers. No streaming yet (that is Day 3).

    pip install anthropic
    export ANTHROPIC_API_KEY=...       (PowerShell: $env:ANTHROPIC_API_KEY="...")
    python chat_memory.py              # type 'quit' to stop
"""
import anthropic

client = anthropic.Anthropic()
history = []            # the model has no memory: THIS list is the memory

while True:
    question = input("\nyou> ").strip()
    if question.lower() in {"quit", "exit"}:
        break
    history.append({"role": "user", "content": question})

    reply = client.messages.create(
        model="claude-opus-5-5",
        max_tokens=500,
        messages=history,          # send the WHOLE conversation every time
    )
    text = "".join(b.text for b in reply.content if b.type == "text")
    print("claude>", text)

    history.append({"role": "assistant", "content": text})
    print(f"  [messages in history: {len(history)}, tokens in: {reply.usage.input_tokens}]")
