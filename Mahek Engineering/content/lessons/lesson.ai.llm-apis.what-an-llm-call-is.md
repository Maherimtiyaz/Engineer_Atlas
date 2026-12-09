---
id: lesson.ai.llm-apis.what-an-llm-call-is
title: What an LLM call is - messages, tokens and cost
type: text
track: ai-engineering
topics: [LLM fundamentals, Tokens and context windows]
est_min: 45
objectives:
  - Describe a model call as a request (model, system prompt, messages, max_tokens) and a reply (content, stop reason, usage).
  - Explain tokens, the context window and why the API is stateless.
  - Estimate the cost of a call and of a day of traffic from token counts and prices.
prerequisites: []
real_world: >
  Every AI feature, from a chat box to a support-ticket summariser, is built from the same call: send some
  messages, get some text back, pay for the tokens. Engineers who understand that call can predict what a
  feature will cost, why a reply was cut off, and why a long conversation suddenly fails.
visual: |
  request                                        reply
  ┌───────────────────────────────┐             ┌──────────────────────────────┐
  │ model:      claude-haiku-5-5  │             │ content:  [text block ...]   │
  │ system:     "You are a tutor" │ ──────────► │ stop_reason: end_turn        │
  │ messages:   user / assistant  │    model    │ usage: input 32, output 41   │
  │ max_tokens: 1024              │             └──────────────────────────────┘
  └───────────────────────────────┘
  context window = input tokens + output tokens must fit (for example 1,000,000)
  cost = input tokens x input price + output tokens x output price
visual_alt: >
  A request box holds the model name, a system prompt, the list of user and assistant messages and
  max_tokens. An arrow through the model leads to a reply box holding the content blocks, the stop reason
  end_turn and token usage of 32 input and 41 output. Below: input plus output tokens must fit inside the
  context window, and cost is input tokens times the input price plus output tokens times the output price.
visual_caption: One call, one bill. Everything the model sees is in the request; nothing is remembered between calls.
references:
  - {resource: hf-llm-course, role: primary, note: "Read chapter 1 on how Transformer models work, and the 'Tokenizers' section of chapter 2."}
  - {resource: yt-campusx-langchain, role: secondary, note: "The early videos on chat models show the same idea of roles and messages, through LangChain."}
walkthrough: |
  # llm_call_basics.py  (plain Python: no API key needed)
  request = {
      "model": "claude-haiku-5-5",
      "max_tokens": 1024,                      # the most tokens the reply may use
      "system": "You are a patient Python tutor. Answer in at most three sentences.",
      "messages": [
          {"role": "user", "content": "What is a list comprehension?"},
      ],
  }

  # The shape of a reply. The values are made up for this example.
  response = {
      "content": [{"type": "text", "text": "A list comprehension builds a new list in one expression..."}],
      "stop_reason": "end_turn",               # or "max_tokens" if the reply was cut off
      "usage": {"input_tokens": 32, "output_tokens": 41},
  }

  PRICE_PER_MTOK = {"input": 0.10, "output": 0.50}   # USD per million tokens; check the current price list
  CONTEXT_WINDOW = 1_000_000                          # tokens; differs per model


  def cost_usd(usage: dict) -> float:
      return (usage["input_tokens"] * PRICE_PER_MTOK["input"]
              + usage["output_tokens"] * PRICE_PER_MTOK["output"]) / 1_000_000


  def fits(input_tokens: int, max_tokens: int, window: int = CONTEXT_WINDOW) -> bool:
      return input_tokens + max_tokens <= window


  print(response["stop_reason"])
  print(f"one call: ${cost_usd(response['usage']):.7f}")
  print(fits(32, 1024), fits(999_500, 1024))
  daily = 10_000 * cost_usd({"input_tokens": 2_000, "output_tokens": 400})
  print(f"10,000 calls a day: ${daily:.2f}")

  # Output:
  # end_turn
  # one call: $0.0000237
  # True False
  # 10,000 calls a day: $4.00
guided_exercise: >
  Run `python llm_call_basics.py` and check the output above. Then work out by hand why one call costs
  $0.0000237 (32 x 0.10 + 41 x 0.50, divided by a million). Finally change the daily traffic to 2,000-token
  prompts with 2,000-token replies and see how much more the output tokens cost than the input tokens.
independent_exercise: >
  A chat feature resends the whole conversation on every turn. Write `conversation_cost(turns, tokens_per_turn)`
  that adds up the cost of every call when each turn adds `tokens_per_turn` input tokens and gets a
  200-token reply. Print the cost of a 5-turn and a 50-turn chat and explain why the second is far more than
  10 times the first.
quiz:
  - id: q.llmapi.1
    stem: A chat app sends a user's second question, but leaves out the first question and answer. What does the model know about the first exchange?
    options: ["Everything, because the API remembers each user", "Only the first question", "Nothing; the API is stateless, so it only sees what is in this request", "Only the system prompt of the first call"]
    answer: 2
    explanation: Each call stands alone. To continue a conversation you send the earlier messages again.
  - id: q.llmapi.2
    stem: A reply comes back with `stop_reason` set to `max_tokens`. What happened?
    options: ["The reply was cut off because it reached the max_tokens limit", "The model finished its answer normally", "The prompt was too long for the context window", "The API key ran out of credit"]
    answer: 0
    explanation: The model stopped because it ran out of output budget, so the text is probably incomplete. Raise max_tokens or ask for a shorter answer.
  - id: q.llmapi.3
    stem: What has to fit inside the context window of a call?
    options: ["Only the system prompt", "Only the newest user message", "Only the output tokens", "The input tokens (system prompt and all messages) plus the output tokens"]
    answer: 3
    explanation: The window is the total the model can handle in one call, so a long history leaves less room for the reply.
  - id: q.llmapi.4
    stem: Input costs $0.10 and output $0.50 per million tokens. Which call costs more?
    options: ["10,000 input tokens and 100 output tokens", "1,000 input tokens and 2,000 output tokens", "They cost the same", "It cannot be worked out from tokens"]
    answer: 1
    explanation: "The first costs (10,000 x 0.10 + 100 x 0.50) / 1,000,000 = $0.00105. The second costs (1,000 x 0.10 + 2,000 x 0.50) / 1,000,000 = $0.0011. Output tokens are five times dearer."
assignment: >
  Pick an AI feature you would like to build (for example "summarise each support ticket"). Write down the
  system prompt, a typical user message, a guess of input and output tokens, and the daily cost at 1,000 and
  at 100,000 calls a day using the walkthrough's `cost_usd`.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Tokens and the model

A large language model (LLM) reads text as **tokens**: whole words, parts of words or punctuation. Given
the tokens so far, it predicts a likely next token, adds it, and repeats until it decides to stop or hits a
limit. The same sentence can be a different number of tokens on different models, so count tokens with the
provider's tools instead of guessing from the number of characters.

## One call, start to finish

A call to a chat model sends a **model** name, an optional **system prompt** (the standing instructions:
role, rules, output format), a list of **messages** that alternate between `user` and `assistant`, and
**max_tokens**, the most tokens the reply may use. The reply holds **content** blocks (check each block's
`type`, since a reply can contain more than text), a **stop_reason** such as `end_turn` or `max_tokens`, and
**usage**, the input and output tokens you are billed for. The API keeps no memory between calls: a
conversation works only because your code sends the whole history each time.

## Context windows and cost

The **context window** is how many tokens one call can hold, input and output together; on
`claude-haiku-5-5` it is 1,000,000 tokens with up to 128,000 output tokens. Cost is tokens times price,
priced separately for input and output, and output is the dearer one. When this lesson was written,
`claude-haiku-5-5` cost $0.10 per million input tokens and $0.50 per million output tokens for prompts up to
100,000 tokens. Prices change, so read them from the provider's current price list before you budget.
