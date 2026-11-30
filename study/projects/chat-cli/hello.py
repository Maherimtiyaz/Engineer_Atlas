"""Step 2: the smallest possible LLM call."""
import anthropic

client = anthropic.Anthropic()          # reads ANTHROPIC_API_KEY
response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=300,
    messages=[{"role": "user", "content": "Explain what a token is in one sentence."}],
)
# The reply is a list of blocks. Print only the text ones.
print("".join(block.text for block in response.content if block.type == "text"))
print("stop_reason:", response.stop_reason)
print("usage:", response.usage.input_tokens, "tokens in,", response.usage.output_tokens, "tokens out")
