"""AI W1D2 — see what the request parameters do (API fundamentals 03-04).

    python params.py
Each experiment sends one small request and prints the reply, stop_reason and tokens.
"""
import anthropic

client = anthropic.Anthropic()          # reads ANTHROPIC_API_KEY
MODEL = "claude-opus-5-5"               # the course notebooks use older model names: use this one


def ask(label: str, **params) -> None:
    params.setdefault("model", MODEL)
    params.setdefault("max_tokens", 200)
    reply = client.messages.create(**params)
    text = "".join(b.text for b in reply.content if b.type == "text")
    print(f"\n== {label}")
    print(text.strip())
    print(f"   stop_reason={reply.stop_reason}  tokens in={reply.usage.input_tokens} out={reply.usage.output_tokens}")


question = [{"role": "user", "content": "List five uses of a database index, one per line."}]

# 1. Normal call: the model finishes on its own -> stop_reason "end_turn"
ask("1. normal", messages=question)

# 2. max_tokens too small: the answer is cut off -> stop_reason "max_tokens"
ask("2. max_tokens=15", messages=question, max_tokens=15)

# 3. stop_sequences: generation stops when the model writes "3." -> stop_reason "stop_sequence"
ask("3. stop at '3.'", messages=question, stop_sequences=["3."])

# 4. A system prompt changes the style of every answer
ask("4. system prompt", messages=question, system="Answer like a pirate, in at most 2 lines.")
