---
id: lesson.ai.agents.tool-calling
title: Tool calling with the Anthropic SDK
type: text
track: ai-engineering
topics: [Tool calling]
est_min: 50
objectives:
  - Describe a Python function to the model as a tool with a name, a description and a JSON Schema for its input.
  - Recognise a `tool_use` reply, run the matching function in your own code and send back a `tool_result` with the same id.
  - Test tool-calling code without an API key by faking the HTTP layer with `httpx2.MockTransport`.
prerequisites: [lesson.ai.llm-apis.messages-api-in-python, lesson.ai.prompting.structured-output-with-pydantic]
real_world: >
  A model only knows what was in its training data and your prompt. Tool calling is how an AI feature reads
  live data (an order status, a calendar, a database row) or takes an action. Support bots, coding assistants
  and every agent framework are built on this same request, run, return cycle, so getting the message shapes
  right once pays off everywhere.
visual: |
  your code                                   Messages API
  ─────────                                   ────────────
  question + tools=[get_order_status]  ──────►  model decides it needs data
                                       ◄──────  stop_reason: tool_use
                                                tool_use {id: toolu_1, name, input: {order_id: A100}}
  get_order_status("A100") -> "shipped"         (runs in YOUR process, not at the provider)
  history + tool_result {toolu_1: shipped} ───►  model writes the answer
                                       ◄──────  stop_reason: end_turn  "Your order A100 has shipped."
visual_alt: >
  Your code sends the question with a list of tools. The API replies with stop reason tool_use and a tool_use
  block holding an id, the tool name and its input. Your code runs the function itself, then sends the whole
  history plus a tool_result block with the same id. The API replies with stop reason end_turn and the final
  text answer.
visual_caption: The model only asks for a tool. Your code decides whether to run it and sends the result back.
references:
  - {resource: yt-campusx-langchain, role: primary, note: "The videos on tools and tool calling show the same cycle (describe a tool, let the model request it, run it, return the result) through LangChain."}
  - {resource: owasp-llm-top-10, role: secondary, note: "Skim the list to see which risks appear once a model can trigger code in your app."}
walkthrough: |
  # order_tools.py    pip install anthropic    (set ANTHROPIC_API_KEY to call the real API)
  import anthropic

  MODEL = "claude-haiku-5-5"
  ORDERS = {"A100": "shipped", "A101": "packing"}      # stands in for your database

  TOOLS = [{
      "name": "get_order_status",
      "description": "Look up the delivery status of one order by its id, for example A100.",
      "input_schema": {
          "type": "object",
          "properties": {"order_id": {"type": "string", "description": "The order id, such as A100"}},
          "required": ["order_id"],
      },
  }]


  def get_order_status(order_id: str) -> str:
      return ORDERS.get(order_id, "unknown order")


  def answer(client: anthropic.Anthropic, question: str) -> str:
      messages = [{"role": "user", "content": question}]
      first = client.messages.create(model=MODEL, max_tokens=1024, tools=TOOLS, messages=messages)
      if first.stop_reason != "tool_use":                  # the model answered without a tool
          return "".join(b.text for b in first.content if b.type == "text")

      messages.append({"role": "assistant", "content": first.content})   # keep the tool_use block
      results = []
      for block in first.content:
          if block.type == "tool_use" and block.name == "get_order_status":
              results.append({
                  "type": "tool_result",
                  "tool_use_id": block.id,                  # must match the request it answers
                  "content": get_order_status(**block.input),
              })
      messages.append({"role": "user", "content": results})

      final = client.messages.create(model=MODEL, max_tokens=1024, tools=TOOLS, messages=messages)
      return "".join(b.text for b in final.content if b.type == "text")


  if __name__ == "__main__":
      print(answer(anthropic.Anthropic(), "Where is my order A100?"))


  # test_order_tools.py    pytest -q    (no API key needed: the HTTP layer is faked)
  import json

  import anthropic
  import httpx2                     # the HTTP library the anthropic SDK is built on

  from order_tools import answer

  REPLIES = [   # what the API would send back, in order
      {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-haiku-5-5",
       "stop_reason": "tool_use", "stop_sequence": None,
       "usage": {"input_tokens": 120, "output_tokens": 30},
       "content": [{"type": "tool_use", "id": "toolu_1", "name": "get_order_status",
                    "input": {"order_id": "A100"}}]},
      {"id": "msg_2", "type": "message", "role": "assistant", "model": "claude-haiku-5-5",
       "stop_reason": "end_turn", "stop_sequence": None,
       "usage": {"input_tokens": 170, "output_tokens": 12},
       "content": [{"type": "text", "text": "Your order A100 has shipped."}]},
  ]


  def test_tool_result_goes_back_with_the_matching_id():
      sent = []

      def fake_api(request: httpx2.Request) -> httpx2.Response:
          sent.append(json.loads(request.content))
          return httpx2.Response(200, json=REPLIES[len(sent) - 1])

      client = anthropic.Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(fake_api)))
      assert answer(client, "Where is my order A100?") == "Your order A100 has shipped."

      second = sent[1]["messages"]
      print([m["role"] for m in second])
      print(second[2]["content"])
      assert [m["role"] for m in second] == ["user", "assistant", "user"]
      assert second[2]["content"] == [{"type": "tool_result", "tool_use_id": "toolu_1", "content": "shipped"}]

  # $ pytest -q -s test_order_tools.py
  # ['user', 'assistant', 'user']
  # [{'type': 'tool_result', 'tool_use_id': 'toolu_1', 'content': 'shipped'}]
  # .
  # 1 passed
  #
  # With a real key, `python order_tools.py` prints the model's own sentence about order A100; the wording
  # depends on the model.
guided_exercise: >
  Save both files, install the SDK and pytest (`pip install anthropic pytest`) and run
  `pytest -q -s test_order_tools.py`. It needs no API key, because `httpx2.MockTransport` answers every
  request inside the process. Read the two printed lines: the second request carries the question, the
  assistant turn with the `tool_use` block, and a user turn with the `tool_result`. Now break the contract on
  purpose: in `order_tools.py` change `"tool_use_id": block.id` to `"tool_use_id": "toolu_x"` and run the test
  again. It fails on the last assertion, which is what would turn into a 400 error from the real API, because
  every tool result must answer a tool request by its id. Put it back. If you have a key, run
  `python order_tools.py` and then ask about order `A999` to see how the model reports `unknown order`.
independent_exercise: >
  Add a second tool, `cancel_order(order_id)`, that only cancels orders whose status is `packing` and
  returns a clear message otherwise. Handle a reply that contains two `tool_use` blocks (send both results
  back in one user message, each with its own id). Write a test whose fake first reply asks for
  `get_order_status` and `cancel_order` together, and check that the second request contains two
  `tool_result` blocks with the right ids.
quiz:
  - id: q.agent.1
    stem: The model replies with `stop_reason` equal to `tool_use`. Who runs the tool?
    options: ["The provider's servers, before the reply is sent", "The model, inside its weights", "Your application code, if it decides to", "Nobody; tool_use is only a suggestion to the user"]
    answer: 2
    explanation: A tool_use block is a request with a name and arguments. Your code chooses whether to run it and returns the result.
  - id: q.agent.2
    stem: What links a `tool_result` block to the request it answers?
    options: ["Its `tool_use_id`, which must equal the `id` of the tool_use block", "The tool name", "The order of the messages only", "The model name"]
    answer: 0
    explanation: One reply can request several tools, so each result carries the id of the request it answers.
  - id: q.agent.3
    stem: Why does the second request include the assistant turn that contains the tool_use block?
    options: ["To make the request cheaper", "Because the SDK requires every message twice", "It does not need to; only the tool_result is sent", "The API is stateless, so a tool_result only makes sense after the tool_use it answers"]
    answer: 3
    explanation: The model sees only what you send. The tool_use block must come right before the user turn that holds its result.
  - id: q.agent.4
    stem: What does `input_schema` in a tool definition do?
    options: ["It runs the tool", "It describes, as JSON Schema, the arguments the model must provide", "It stores the tool's output", "It sets the model's temperature"]
    answer: 1
    explanation: The schema and the description are all the model knows about the tool, so make both precise.
assignment: >
  Give the chat script from the model API stage one real tool that reads from your own data (a JSON file or
  a database table), with a precise description and schema, and an offline pytest that fakes a tool_use
  reply followed by an end_turn reply.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Describing a tool

A tool is a name, a description and an `input_schema` written as JSON Schema. Pass a list of them as
`tools=` to `client.messages.create`. The model never sees your Python function, only this description, so
say what the tool does, when to use it and what each argument means. Clear names and descriptions matter
more than anything else for whether the model picks the right tool with the right arguments.

## The request, run, return cycle

When the model wants a tool, the reply has `stop_reason` equal to `"tool_use"` and one or more `tool_use`
blocks, each with an `id`, a `name` and an `input` dictionary. Your code runs the function, then sends the
history again with the assistant turn (unchanged) and a new user turn holding one `tool_result` block per
request, each with the matching `tool_use_id`. The next reply is usually the final answer with
`stop_reason` equal to `"end_turn"`, but it may ask for another tool. The next lesson turns this into a
loop.

## Testing without a key

The SDK sends its requests through `httpx2`, the HTTP library installed with it. Give the client an
`httpx2.Client` with a `MockTransport`, and a plain function answers each request with a reply you wrote.
Your test then controls exactly what the "model" says and can check exactly what your code sent back. This
makes tool-calling code fast and free to test, and it lets you test rare replies, such as two tool calls at
once, that a real model gives only occasionally.
