---
id: lesson.ai.prompting.structured-output-with-pydantic
title: Structured output validated with Pydantic
type: text
track: ai-engineering
topics: [Structured outputs, Prompt engineering]
est_min: 55
objectives:
  - Describe the output you need as a Pydantic model and validate model replies with `model_validate_json`.
  - Retry an invalid reply by showing the model its answer and the validation error.
  - Extract data through a tool whose input schema comes from the Pydantic model, and validate the tool input.
  - Use the SDK's `messages.parse` helper and explain why validation still matters.
prerequisites: [lesson.ai.prompting.templates-and-testing]
real_world: >
  Backends need data, not prose: a ticket with a priority, an invoice with a total, an address with a postcode.
  When a model's output goes into a database or another service, it must have the right fields and allowed
  values every time. Pydantic gives you that guarantee in Python, and the retry loop or a schema-backed
  tool keeps the model on track.
visual: |
  bug report ──► model ──► reply text ──► Ticket.model_validate_json(reply)
                    ▲                         │ ok ──────────────► Ticket(title, priority, tags)
                    │                         │ ValidationError
                    └── "That reply was invalid: <error>. Reply with corrected JSON only."
                        (at most max_attempts, then raise)

  tool route:  tools=[{name, description, input_schema: Ticket.model_json_schema()}]
               tool_use block .input ──► Ticket.model_validate(input)
visual_alt: >
  A bug report goes to the model. Its reply text is validated with Ticket.model_validate_json. If it is valid,
  a Ticket comes out. If a ValidationError is raised, the reply and the error are sent back with a request
  for corrected JSON, up to max_attempts times, after which the function raises. Below, the tool route: a
  tool whose input_schema is the Ticket JSON Schema; the input of the returned tool_use block is validated
  with Ticket.model_validate.
visual_caption: The schema tells the model what to produce; Pydantic checks that it did.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read 'Request Body': the same Pydantic models that validate API requests validate model output here."}
  - {resource: yt-campusx-langchain, role: secondary, note: "The playlist also shows structured output through LangChain, for comparison."}
walkthrough: |
  # extract.py
  from typing import Literal

  from pydantic import BaseModel, Field, ValidationError


  class Ticket(BaseModel):
      title: str = Field(max_length=80)
      priority: Literal["low", "medium", "high"]
      tags: list[str]


  SYSTEM = """Turn the user's bug report into one JSON object with these keys:
  - title: a short summary, at most 80 characters
  - priority: one of "low", "medium", "high"
  - tags: a list of short lowercase words
  Reply with the JSON object only: no code fences, no other text."""


  def extract_ticket(complete, report: str, max_attempts: int = 3) -> Ticket:
      """complete(system, messages) -> str is any function that calls a model."""
      messages = [{"role": "user", "content": report}]
      for _ in range(max_attempts):
          reply = complete(SYSTEM, messages)
          try:
              return Ticket.model_validate_json(reply)          # parse + validate in one step
          except ValidationError as e:
              # Show the model its own answer and exactly what was wrong, then ask again.
              messages = messages + [
                  {"role": "assistant", "content": reply},
                  {"role": "user", "content": f"That reply was invalid:\n{e}\nReply with corrected JSON only."},
              ]
      raise ValueError(f"no valid ticket after {max_attempts} attempts")


  def claude_complete(system: str, messages: list[dict]) -> str:
      import anthropic                                           # pip install anthropic
      client = anthropic.Anthropic()
      message = client.messages.create(model="claude-haiku-5-5", max_tokens=1024,
                                       system=system, messages=messages)
      return "".join(b.text for b in message.content if b.type == "text")


  # test_extract.py    run with: pytest -q   (scripted replies, no API key)
  import pytest

  from extract import Ticket, extract_ticket


  def scripted(*replies):
      """A fake model that returns the given replies in order and records what it was sent."""
      calls = []

      def complete(system, messages):
          calls.append(messages)
          return replies[len(calls) - 1]
      return complete, calls


  def test_valid_json_on_the_first_try():
      complete, calls = scripted('{"title": "Login fails", "priority": "high", "tags": ["auth"]}')
      assert extract_ticket(complete, "I cannot log in!") == Ticket(title="Login fails", priority="high", tags=["auth"])
      assert len(calls) == 1


  def test_invalid_replies_are_retried_with_the_error():
      complete, calls = scripted(
          "Sure! Here is your ticket.",                                    # not JSON
          '{"title": "Login fails", "priority": "urgent", "tags": []}',   # priority not allowed
          '{"title": "Login fails", "priority": "high", "tags": []}',
      )
      assert extract_ticket(complete, "I cannot log in!").priority == "high"
      assert len(calls) == 3
      assert "Input should be 'low', 'medium' or 'high'" in calls[2][-1]["content"]


  def test_gives_up_after_max_attempts():
      complete, _ = scripted("nope", "still nope")
      with pytest.raises(ValueError, match="after 2 attempts"):
          extract_ticket(complete, "x", max_attempts=2)

  # $ pytest -q
  # ...                                     [100%]
  # 3 passed
guided_exercise: >
  Save both files, install `pydantic` and `pytest`, and run `pytest -q`: 3 tests pass. In a Python shell, run
  `Ticket.model_validate_json('{"title": "Login fails", "priority": "urgent", "tags": []}')` and read the
  error: it names the field and the allowed values, which is exactly what the retry message sends back.
  Then change the default `max_attempts` to 1: `test_invalid_replies_are_retried_with_the_error` now fails
  with ValueError. Put it back, set your API key and try
  `extract_ticket(claude_complete, "The app logs me out every time I rotate my phone")`.
independent_exercise: >
  Write the tool route as a function `extract_with_tool(client, report) -> Ticket`: offer one tool named
  `save_ticket` whose `input_schema` is `Ticket.model_json_schema()`, ask the model to use it, find the
  `tool_use` block in the reply, and validate its `input` with `Ticket.model_validate`. Raise a clear error
  when no tool_use block comes back. Test it offline with `httpx2.MockTransport` returning a reply whose
  content is `[{"type": "tool_use", "id": "toolu_1", "name": "save_ticket", "input": {...}}]` and whose
  `stop_reason` is `tool_use`.
quiz:
  - id: q.prompt.9
    stem: "What does `Ticket.model_validate_json(reply)` do when the reply sets priority to \"urgent\"?"
    options: ["Stores urgent, since any string is accepted", "Silently changes it to high", "Raises ValidationError saying priority should be 'low', 'medium' or 'high'", "Returns None"]
    answer: 2
    explanation: The Literal type allows only the listed values, and the error says which field failed and why.
  - id: q.prompt.10
    stem: When validation fails, why does the retry send the model its own reply and the error message?
    options: ["So the model can see exactly what was wrong and correct it, instead of guessing again from scratch", "To make the request longer", "Because the API needs the previous reply to answer", "To reset the conversation"]
    answer: 0
    explanation: A specific error ("priority should be low, medium or high") usually gets fixed on the next attempt. Always cap the number of attempts.
  - id: q.prompt.11
    stem: In the tool route, where is the extracted data in the reply?
    options: ["In the text of the first text block", "In the usage field", "In the stop_reason", "In the `input` of the `tool_use` content block"]
    answer: 3
    explanation: The model fills in the tool's input to match its input_schema. Read it from the tool_use block and still validate it with Pydantic.
  - id: q.prompt.12
    stem: "`client.messages.parse(..., output_format=Ticket)` sends Ticket's schema to the API. Why can it still raise a ValidationError?"
    options: ["It never can", "Some constraints, such as max_length on a string, are not enforced by the API and are checked by Pydantic after the reply arrives", "Because parse ignores the schema", "Because Pydantic cannot read JSON"]
    answer: 1
    explanation: The SDK moves unsupported constraints into the field description and validates them on your side. Catch ValidationError either way.
assignment: >
  Build `POST /tickets/from-text` in FastAPI: it takes a bug report, extracts a Ticket with `extract_ticket`,
  stores it, and returns it with 201. Return 422 with a clear message if no valid ticket comes back after
  three attempts. Test the endpoint with scripted replies, including one that needs a retry.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Describe the output as a model

A Pydantic model is the contract for what the backend accepts: field names, types, allowed values
(`Literal`) and limits (`Field(max_length=80)`). Put the same contract into the prompt in plain words, ask
for the JSON object only, and validate the reply with `Ticket.model_validate_json(reply)`, which parses and
checks in one step. Anything that fails raises `ValidationError` with the field and the reason, and never
reaches your database.

## Retry with the error

Models occasionally add a sentence before the JSON, wrap it in code fences, or pick a value outside the
list. Instead of failing, send back the reply and the validation error and ask for corrected JSON, at most
a few times, then raise. Make the model call a parameter (`complete`) so tests can script the replies and
check the whole loop offline.

## Schema-backed routes

You can also hand the schema to the API. In the **tool route**, you offer a tool whose `input_schema` is
`Ticket.model_json_schema()`, and the model's answer arrives as the `input` of a `tool_use` block; check that
the block exists and validate it with `Ticket.model_validate`. The SDK's
`client.messages.parse(..., output_format=Ticket)` sends the schema as the required output format and
returns `response.parsed_output` as a `Ticket`. Constraints the API does not enforce, such as `max_length`,
are still checked by Pydantic, so keep catching `ValidationError` on every route.
