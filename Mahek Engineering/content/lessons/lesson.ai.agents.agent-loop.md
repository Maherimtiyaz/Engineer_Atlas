---
id: lesson.ai.agents.agent-loop
title: A safe agent loop with a step limit
type: text
track: ai-engineering
topics: [AI agents, LangGraph, Multi-agent systems]
est_min: 55
objectives:
  - Write an agent loop that calls the model, runs the tools it asks for and stops on `end_turn`.
  - Bound the loop with a step limit and stop safely on any other stop reason.
  - Keep tools safe with an allowlist, read-only defaults, capped output and errors returned as `is_error` results.
  - Explain when a framework such as LangGraph, or several cooperating agents, is worth its extra complexity.
prerequisites: [lesson.ai.agents.tool-calling]
real_world: >
  An agent is a model that decides its own next step: search, read, search again, then answer. That
  freedom is useful and risky. A loop with no limit can run up a large bill, and a tool that deletes or
  sends things can be triggered by text the model read in a document (prompt injection). Real agent
  products differ in many ways, but all of them have a step limit, a fixed set of tools and careful error
  handling at their core.
visual: |
  question
     │
     ▼
  ┌─ step 1..max_steps ───────────────────────────────┐
  │  model call ──► stop_reason?                       │
  │                  ├─ end_turn ───────────► return answer
  │                  ├─ tool_use ─► run_tool(name, input)
  │                  │               ├─ name not in allowlist ─► is_error
  │                  │               ├─ raises ────────────────► is_error
  │                  │               └─ ok (output capped) ────► tool_result
  │                  │              append results, loop again │
  │                  └─ anything else (max_tokens, refusal) ─► stop, run nothing
  └────────────────────────────────────────────────────┘
     │ no answer after max_steps
     ▼
  StepLimitReached
visual_alt: >
  The question enters a loop that runs at most max_steps times. Each step calls the model and checks the
  stop reason. end_turn returns the answer. tool_use runs each requested tool through run_tool, which
  returns an error result for a tool outside the allowlist or a tool that raises, and otherwise a capped
  result; the results are appended and the loop continues. Any other stop reason stops without running
  anything. If no answer arrives within max_steps, StepLimitReached is raised.
visual_caption: The model chooses the next step; your loop decides how many steps it gets and what tools can do.
references:
  - {resource: yt-campusx-langgraph, role: primary, note: "Builds agents with LangGraph. Watch after this lesson to see the same loop expressed as a graph of nodes and edges."}
  - {resource: owasp-llm-top-10, role: secondary, note: "Read the Excessive Agency entry: it explains why tools should do as little as possible."}
  - {resource: langchain-academy, role: deep, note: "The free LangGraph introduction course, for when you want a framework for longer agent workflows."}
walkthrough: |
  # agent.py    pip install anthropic
  import anthropic

  MODEL = "claude-haiku-5-5"
  NOTES = {
      "tcp": "TCP opens a connection with a three-way handshake: SYN, SYN-ACK, ACK.",
      "gil": "The GIL lets only one thread run Python bytecode at a time.",
  }


  def search_notes(query: str) -> str:
      """Find notes whose text contains the query. Returns their names."""
      hits = [name for name, text in NOTES.items() if query.lower() in text.lower()]
      return ", ".join(hits) or "no matches"


  def read_note(name: str) -> str:
      """Return the full text of one note, by name."""
      if name not in NOTES:
          raise ValueError(f"no note called {name!r}")
      return NOTES[name]


  # The allowlist: the model can only reach these functions, and both only read data.
  TOOLS = {
      "search_notes": (search_notes, {"type": "object", "properties": {"query": {"type": "string"}},
                                      "required": ["query"]}),
      "read_note": (read_note, {"type": "object", "properties": {"name": {"type": "string"}},
                                "required": ["name"]}),
  }
  TOOL_DEFS = [{"name": n, "description": f.__doc__, "input_schema": s}
               for n, (f, s) in TOOLS.items()]


  class StepLimitReached(Exception):
      pass


  def run_tool(name: str, args: dict) -> tuple[str, bool]:
      """Run one tool safely. Returns (text for the model, is_error)."""
      if name not in TOOLS:
          return f"unknown tool {name!r}", True
      func, _schema = TOOLS[name]
      try:
          return str(func(**args))[:2000], False          # cap what goes back into the context
      except Exception as e:                               # a bad argument must not crash the agent
          return f"{type(e).__name__}: {e}", True


  def run_agent(client: anthropic.Anthropic, question: str, max_steps: int = 5) -> str:
      messages = [{"role": "user", "content": question}]
      for step in range(1, max_steps + 1):
          reply = client.messages.create(model=MODEL, max_tokens=1024, tools=TOOL_DEFS, messages=messages)
          if reply.stop_reason == "end_turn":
              return "".join(b.text for b in reply.content if b.type == "text")
          if reply.stop_reason != "tool_use":              # max_tokens, refusal, ...: do not run anything
              raise RuntimeError(f"stopped early: {reply.stop_reason}")
          messages.append({"role": "assistant", "content": reply.content})
          results = []
          for block in reply.content:
              if block.type == "tool_use":
                  text, failed = run_tool(block.name, block.input)
                  print(f"step {step}: {block.name}({block.input}) -> {text!r}")
                  results.append({"type": "tool_result", "tool_use_id": block.id,
                                  "content": text, "is_error": failed})
          messages.append({"role": "user", "content": results})
      raise StepLimitReached(f"no final answer after {max_steps} model calls")


  if __name__ == "__main__":
      print(run_agent(anthropic.Anthropic(), "What does my note about handshakes say?"))


  # test_agent.py    pytest -q -s    (offline: a fake transport plays the model)
  import json

  import anthropic
  import httpx2
  import pytest

  from agent import StepLimitReached, run_agent


  def message(stop_reason, content):
      return {"id": "msg", "type": "message", "role": "assistant", "model": "claude-haiku-5-5",
              "stop_reason": stop_reason, "stop_sequence": None,
              "usage": {"input_tokens": 100, "output_tokens": 20}, "content": content}


  def tool_use(id_, name, args):
      return {"type": "tool_use", "id": id_, "name": name, "input": args}


  def fake_client(replies, sent):
      def handler(request: httpx2.Request) -> httpx2.Response:
          sent.append(json.loads(request.content))
          return httpx2.Response(200, json=replies(len(sent)))
      return anthropic.Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(handler)))


  def test_tool_then_answer():
      script = [
          message("tool_use", [tool_use("t1", "search_notes", {"query": "handshake"})]),
          message("tool_use", [tool_use("t2", "read_note", {"name": "tcp"})]),
          message("end_turn", [{"type": "text", "text": "Your note says: SYN, SYN-ACK, ACK."}]),
      ]
      sent = []
      answer = run_agent(fake_client(lambda n: script[n - 1], sent), "What does my handshake note say?")
      assert answer == "Your note says: SYN, SYN-ACK, ACK."
      assert len(sent) == 3
      assert sent[2]["messages"][-1]["content"][0]["content"].startswith("TCP opens")


  def test_unknown_tool_goes_back_as_an_error():
      script = [
          message("tool_use", [tool_use("t1", "delete_all_notes", {})]),
          message("end_turn", [{"type": "text", "text": "I cannot do that."}]),
      ]
      sent = []
      run_agent(fake_client(lambda n: script[n - 1], sent), "Delete everything")
      result = sent[1]["messages"][-1]["content"][0]
      assert result["is_error"] is True and "unknown tool" in result["content"]


  def test_step_limit_stops_a_model_that_never_finishes():
      sent = []
      looping = lambda n: message("tool_use", [tool_use(f"t{n}", "search_notes", {"query": "x"})])
      with pytest.raises(StepLimitReached):
          run_agent(fake_client(looping, sent), "Loop forever", max_steps=3)
      assert len(sent) == 3          # exactly max_steps calls, then it gave up

  # $ pytest -q -s test_agent.py
  # step 1: search_notes({'query': 'handshake'}) -> 'tcp'
  # step 2: read_note({'name': 'tcp'}) -> 'TCP opens a connection with a three-way handshake: SYN, SYN-ACK, ACK.'
  # .step 1: delete_all_notes({}) -> "unknown tool 'delete_all_notes'"
  # .step 1: search_notes({'query': 'x'}) -> 'no matches'
  # step 2: search_notes({'query': 'x'}) -> 'no matches'
  # step 3: search_notes({'query': 'x'}) -> 'no matches'
  # .
  # 3 passed
guided_exercise: >
  Run `pytest -q -s test_agent.py` and match each printed step to the fake reply that caused it. Then try
  three changes, one at a time. (1) In `test_tool_then_answer`, call `run_agent(..., max_steps=2)`: the test
  now fails with `StepLimitReached`, because the answer would only arrive on the third call. (2) In a Python
  shell, run `from agent import run_tool` and `run_tool("read_note", {"title": "tcp"})`: you get
  `("TypeError: read_note() got an unexpected keyword argument 'title'", True)` instead of a crash, so the
  model can read the error and correct itself. (3) Run `run_tool("read_note", {"name": "nope"})` and check
  that the error text says which note was missing.
independent_exercise: >
  Add a tool `add_note(name, text)` that writes to `NOTES`. Because it changes data, do not let the model
  run it directly: make `run_agent` take an `approve(name, args) -> bool` callback that is asked before any
  tool in a `WRITE_TOOLS` set runs, and return an `is_error` result saying "the user declined" when it
  returns False. Add a test where approve always returns False and check that `NOTES` did not change.
quiz:
  - id: q.agent.5
    stem: Why does the loop have a `max_steps` limit?
    options: ["The API refuses more than five calls", "A model can keep asking for tools without finishing, and every step costs time and tokens", "To make answers shorter", "Tools can only run once"]
    answer: 1
    explanation: The limit turns a runaway loop into a clear error that you can log and show to the user.
  - id: q.agent.6
    stem: The model asks for a tool called `delete_all_notes`, which is not in `TOOLS`. What should the loop do?
    options: ["Find a function with that name with getattr and run it", "Crash, so the developer notices", "Ignore the request and send no tool_result", "Send back an is_error tool_result saying the tool is unknown, and continue"]
    answer: 3
    explanation: Only allowlisted functions can run. Every tool_use still needs a tool_result, so the error is reported back to the model.
  - id: q.agent.7
    stem: A reply ends with `stop_reason` equal to `max_tokens` and contains a half-written tool_use block. What is the safe action?
    options: ["Stop without running anything (or retry with a higher max_tokens)", "Run the tool with whatever input arrived", "Guess the missing arguments", "Remove the tool from the list"]
    answer: 0
    explanation: A cut-off reply can hold incomplete arguments. Never run a tool from it.
  - id: q.agent.8
    stem: When is a framework like LangGraph, or a set of cooperating agents, worth adding?
    options: ["Always, even for one tool call", "Never; frameworks cannot call tools", "When the workflow needs branching, saved state, human approval steps or separate specialised roles that a plain loop makes hard to manage", "Only when the model is very small"]
    answer: 2
    explanation: Start with a plain loop. Reach for a graph or several agents when the control flow itself becomes the hard part.
assignment: >
  Build a small read-only "study assistant" agent over a folder of your own Markdown notes with two tools
  (search and read), a step limit, capped tool output and an offline test suite that covers a normal answer,
  an unknown tool and the step limit.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## The loop

An agent loop repeats one step: call the model with the history and the tools, then look at
`stop_reason`. On `end_turn`, return the text. On `tool_use`, run every requested tool, append the
assistant turn and a user turn with the results, and go round again. On anything else, such as
`max_tokens` or `refusal`, stop without running tools, because the reply may be incomplete. A `for` loop
with `max_steps` bounds the whole thing, so the worst case is known in advance.

## Safe tools

The model's choice of tool is driven by text, and text can come from users or from documents that contain
hostile instructions. So treat every tool request as untrusted input. Keep an allowlist (a dictionary from
name to function) and never look functions up by name with `getattr`. Prefer tools that only read. Catch
exceptions and return them as `is_error` results so the model can recover, and cap the size of what goes
back into the context. Any tool that writes, sends or spends should need a human's approval.

## Graphs and multiple agents

LangGraph describes an agent as a graph: nodes do work (call the model, run tools), edges decide what runs
next, and a shared state flows between them, with built-in support for saving state and pausing for
approval. Multi-agent systems split work between agents with different prompts and tools, for example a
planner that hands tasks to a researcher and a writer. Both add moving parts. Learn the plain loop first;
it is what these frameworks run underneath.
