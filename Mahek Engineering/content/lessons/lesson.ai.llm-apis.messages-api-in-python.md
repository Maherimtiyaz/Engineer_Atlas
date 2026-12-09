---
id: lesson.ai.llm-apis.messages-api-in-python
title: Calling the Messages API from Python
type: text
track: ai-engineering
topics: [Model APIs, Tokens and context windows]
est_min: 50
objectives:
  - Install the `anthropic` SDK and create a client that reads the API key from the environment.
  - Send a request with a system prompt and read the text, stop reason and token usage from the reply.
  - Keep a multi-turn conversation by resending the history, and count its tokens before sending.
prerequisites: [lesson.ai.llm-apis.what-an-llm-call-is]
real_world: >
  A backend that adds an AI feature calls a model API from Python like any other HTTP service, through the
  provider's SDK. Getting the basics right (key in the environment, reading only text blocks, noticing a
  cut-off reply, watching the token count of a growing conversation) prevents the most common production
  surprises.
visual: |
  history = []                                       Messages API
  ask("What is a list comprehension?")
     history: [user]                     ──────────►  reply 1
     history: [user, assistant]          ◄──────────
  ask("Rewrite it as a for loop")
     history: [user, assistant, user]    ──────────►  reply 2   (the whole history is sent again)
     history: [user, assistant, user, assistant]
  count_tokens(history)                  ──────────►  input_tokens (free, no reply generated)
visual_alt: >
  A history list starts empty. The first ask sends one user message and appends the assistant reply. The
  second ask sends user, assistant and the new user message, because the whole history is sent every time,
  and appends the second reply. Finally count_tokens sends the history and returns its input token count
  without generating a reply.
visual_caption: Your code owns the conversation. The API only ever sees the list you send.
references:
  - {resource: yt-campusx-langchain, role: primary, note: "The chat model videos show messages, roles and a conversation history built in Python."}
  - {resource: python-tutorial, role: secondary, note: "Read 'Data Structures' if lists of dictionaries still feel unfamiliar."}
walkthrough: |
  # ask.py    pip install anthropic    then set ANTHROPIC_API_KEY in your environment
  import anthropic

  MODEL = "claude-haiku-5-5"
  SYSTEM = "You are a patient Python tutor. Answer in at most three sentences."
  client = anthropic.Anthropic()          # reads ANTHROPIC_API_KEY from the environment


  def reply_text(message) -> str:
      # content is a list of blocks; keep only the text ones
      return "".join(block.text for block in message.content if block.type == "text")


  def ask(history: list[dict], question: str) -> str:
      history.append({"role": "user", "content": question})
      message = client.messages.create(
          model=MODEL, max_tokens=1024, system=SYSTEM, messages=history,
      )
      answer = reply_text(message)
      history.append({"role": "assistant", "content": answer})   # the API is stateless: we keep the history
      if message.stop_reason == "max_tokens":
          print("(warning: the reply was cut off at max_tokens)")
      print(f"[{message.stop_reason}] input={message.usage.input_tokens} output={message.usage.output_tokens}")
      return answer


  if __name__ == "__main__":
      history: list[dict] = []
      print(ask(history, "What is a Python list comprehension?"))
      print(ask(history, "Rewrite the example from your last answer as a for loop."))
      count = client.messages.count_tokens(model=MODEL, system=SYSTEM, messages=history)
      print("the conversation is now", count.input_tokens, "input tokens")

  # Each ask prints a line like "[end_turn] input=... output=..." and then the answer. The numbers and
  # the wording depend on the model. The input count of the second call is larger, because it carries
  # the first question and answer as well.
guided_exercise: >
  Create an API key in the Anthropic Console, set it as the environment variable `ANTHROPIC_API_KEY` (never
  paste it into the code), install the SDK with `pip install anthropic` and run `python ask.py`. Compare the
  input token counts of the two calls. Then call `ask` with `max_tokens=20` (add a parameter for it) and a
  question that needs a long answer: `stop_reason` should be `max_tokens` and the warning should print.
independent_exercise: >
  Turn `ask.py` into a small terminal chat: read questions with `input()` in a loop until the user types
  `quit`. Before each call, use `count_tokens` and, if the history is above 5,000 input tokens, drop the
  oldest user and assistant pair (always remove them in pairs, so the history still starts with a user
  message). Print how many tokens each turn used.
quiz:
  - id: q.llmapi.5
    stem: Where should the API key come from in `ask.py`?
    options: ["A string literal in the source code, so it is easy to find", "A query parameter on every request", "The ANTHROPIC_API_KEY environment variable, which `anthropic.Anthropic()` reads by itself", "The system prompt"]
    answer: 2
    explanation: Keys in source code end up in git history and screenshots. The SDK reads the environment variable for you.
  - id: q.llmapi.6
    stem: Why does `reply_text` loop over `message.content` and keep only blocks whose type is `text`?
    options: ["Because a reply is a list of blocks and may contain other kinds of block besides text", "Because content is always a single string", "Because the SDK returns bytes", "To remove the system prompt from the reply"]
    answer: 0
    explanation: Content is a list of typed blocks (text, tool use, thinking and others). Reading `content[0].text` blindly breaks when the first block is not text.
  - id: q.llmapi.7
    stem: The second call in the walkthrough reports more input tokens than the first. Why?
    options: ["The model got slower", "Input tokens include the reply of the same call", "The system prompt is counted twice", "The second request carries the first question and answer as well as the new question"]
    answer: 3
    explanation: The history grows each turn and is sent in full, so long chats cost more per turn and can eventually overflow the context window.
  - id: q.llmapi.8
    stem: What does `client.messages.count_tokens(...)` give you?
    options: ["The number of tokens left on your account", "The number of input tokens the request would use, without generating a reply", "The output tokens of the last reply", "The size of the context window"]
    answer: 1
    explanation: Counting first lets you trim history or refuse a too-large request before you pay for it.
assignment: >
  Write `chat_cli.py`, a terminal chat with a system prompt of your choice that keeps history, warns when a
  reply is cut off at max_tokens, and prints the total input and output tokens and the estimated cost when
  the user quits.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Client and key

`pip install anthropic` installs the official SDK. `anthropic.Anthropic()` creates a client and reads the
key from the `ANTHROPIC_API_KEY` environment variable, so the key never appears in your code or your git
history. Create one client and reuse it: it keeps connections open between calls.

## Reading a reply

`client.messages.create(model=..., max_tokens=..., system=..., messages=[...])` returns a `Message`.
Its `content` is a list of blocks, so keep the blocks whose `type` is `"text"`. Always look at
`stop_reason`: `end_turn` means the model finished, `max_tokens` means the text is cut off. `usage` holds
`input_tokens` and `output_tokens`, which is what you pay for. On models that think before answering, the
thinking also counts towards `max_tokens` and output tokens, so do not set `max_tokens` too tight.

## Conversations and token counts

The API is stateless, so a conversation is a list your code keeps: append the user message, send the whole
list, append the assistant reply. The list must start with a `user` message. Because the whole list is sent
every turn, input tokens grow with each turn. `client.messages.count_tokens(model=..., system=..., messages=...)`
tells you the input size before you send, so you can trim or summarise old turns in time.
