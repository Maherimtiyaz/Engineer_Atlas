"""Week 1 · Day 1 — your first LLM program, written by hand.

A terminal chat with Claude that:
  1. streams the answer word by word,
  2. remembers the conversation (you send the whole history every time),
  3. prints how many tokens each turn used and what it cost.

Setup:
    pip install anthropic
    export ANTHROPIC_API_KEY=...        (Windows PowerShell: $env:ANTHROPIC_API_KEY="...")
Run:
    python chat.py
Type 'quit' to stop.
"""
import anthropic

MODEL = "claude-opus-5-5"
PRICE_IN, PRICE_OUT = 4.00, 20.00   # US$ per 1 million tokens for this model
SYSTEM = "You are a patient tutor. Answer in at most 5 short sentences."

client = anthropic.Anthropic()      # reads ANTHROPIC_API_KEY from the environment
history = []                        # the model has no memory: THIS list is the memory
total_cost = 0.0

while True:
    question = input("\nyou> ").strip()
    if question.lower() in {"quit", "exit"}:
        break
    if not question:
        continue
    history.append({"role": "user", "content": question})

    print("claude> ", end="", flush=True)
    try:
        with client.messages.stream(
            model=MODEL,
            max_tokens=1024,
            system=SYSTEM,
            messages=history,
        ) as stream:
            for text in stream.text_stream:     # pieces arrive as they are generated
                print(text, end="", flush=True)
            reply = stream.get_final_message()
    except anthropic.APIStatusError as err:
        print(f"\n[API error {err.status_code}] {err.message}")
        history.pop()                           # forget the question that failed
        continue
    except anthropic.APIConnectionError:
        print("\n[network error] check your internet connection")
        history.pop()
        continue

    history.append({"role": "assistant", "content": reply.content})

    used_in, used_out = reply.usage.input_tokens, reply.usage.output_tokens
    cost = used_in / 1e6 * PRICE_IN + used_out / 1e6 * PRICE_OUT
    total_cost += cost
    print(f"\n  [{used_in} tokens in, {used_out} out, ${cost:.5f} this turn, ${total_cost:.5f} total]")
