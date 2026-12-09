---
id: lesson.sec.agent-least-privilege-tools
title: Least-privilege tools and strict arguments
type: text
track: ai-engineering
topics: [Tool calling, AI agents, AI security]
est_min: 50
objectives:
  - Replace broad agent tools (any file, any user, any command) with narrow ones that each do one allowed thing.
  - Validate every tool argument with a strict Pydantic model that rejects extra fields, wrong types and unexpected formats.
  - Confine file access to one folder with `resolve()` and `is_relative_to()`, including through `..` and symlinks.
  - Bind tools to the logged-in user so the model can never choose whose data a tool reads.
prerequisites: [lesson.ai.agents.agent-loop, lesson.sec.llm-data-disclosure-agency]
real_world: >
  An agent's tools are the only way its words turn into actions, so they are where security is decided.
  Model providers and agent frameworks hand your code a tool name and some JSON arguments; what happens next is
  entirely up to you. A `read_file(path)` tool that opens any path, or a `get_invoice(user, id)` that trusts
  the user the model names, turns one injected sentence into a data breach. Narrow tools with strict
  arguments and server-side checks keep the damage small even when the model is fully fooled.
visual: |
  model proposes: read_note {"name": "../bob/secret.md", "user": "bob"}
                                   │
                    ┌──────────────▼───────────────┐
                    │ 1. tool in the allowlist?    │  no ─► "unknown tool"
                    │ 2. args match strict schema? │  no ─► "invalid arguments"
                    │ 3. resolved path inside home?│  no ─► "outside your notes folder"
                    │ 4. owner == session user?    │  no ─► "no such invoice"
                    └──────────────┬───────────────┘
                                   ▼
                              run the tool      (errors go back to the model as is_error)
visual_alt: >
  The model proposes a call to read_note with a path that climbs out of the folder and an extra user field.
  The call passes through four checks in code: is the tool in the allowlist, do the arguments match a strict
  schema, does the resolved path stay inside the user's home folder, and does the item belong to the session
  user. Any failed check returns an error message instead of running the tool. Only a call that passes all
  four runs.
visual_caption: The model proposes; four checks in your code decide.
references:
  - {resource: owasp-llm-top-10, role: primary, note: "Read the excessive agency entry: its causes (too much functionality, too many permissions, too much autonomy) map onto the narrow tools built here."}
  - {resource: owasp-cheat-sheets, role: secondary, note: "The Input Validation cheat sheet explains allowlists, and the Authorization cheat sheet explains checking ownership on every request."}
  - {resource: pytest-docs, role: secondary, note: "The page on the tmp_path fixture, used here to build a throwaway folder tree with a symlink."}
walkthrough: |
  # tools.py    pip install pydantic
  from pathlib import Path

  from pydantic import BaseModel, ConfigDict, Field, ValidationError

  INVOICES = {"inv-1001": {"owner": "alice", "total": 40}, "inv-2002": {"owner": "bob", "total": 900}}


  # == Too much power: what an agent should never be given ==
  def read_file_unsafe(path: str) -> str:
      return Path(path).read_text()                          # any file the server process can read


  def get_invoice_unsafe(user: str, invoice_id: str) -> dict:
      return INVOICES[invoice_id]                            # trusts whatever user the model names


  # == Least privilege: narrow tools, strict arguments, bound to the logged-in user ==
  class ReadNoteArgs(BaseModel):
      model_config = ConfigDict(extra="forbid", strict=True)     # unknown or mistyped fields fail
      name: str = Field(pattern=r"^[a-z0-9-]{1,40}\.md$")      # a plain file name, nothing else


  class InvoiceArgs(BaseModel):
      model_config = ConfigDict(extra="forbid", strict=True)
      invoice_id: str = Field(pattern=r"^inv-\d{4}$")


  def make_tools(session_user: str, notes_root: Path) -> dict:
      """Build the tool set for ONE request. The user comes from the login session, not the model."""
      home = (notes_root / session_user).resolve()

      def read_note(args: ReadNoteArgs) -> str:
          path = (home / args.name).resolve()                  # follows symlinks and '..'
          if not path.is_relative_to(home):                    # second check, in case the pattern changes
              raise PermissionError("outside your notes folder")
          if not path.is_file():
              raise LookupError("no such note")                # no server paths in the message
          return path.read_text()[:2000]

      def get_invoice(args: InvoiceArgs) -> dict:
          inv = INVOICES.get(args.invoice_id)
          if inv is None or inv["owner"] != session_user:      # same answer for "missing" and "not yours"
              raise LookupError("no such invoice")
          return {"invoice_id": args.invoice_id, "total": inv["total"]}

      return {"read_note": (read_note, ReadNoteArgs), "get_invoice": (get_invoice, InvoiceArgs)}


  def call_tool(tools: dict, name: str, raw_args: dict) -> tuple[str, bool]:
      """Validate, then run. Returns (text for the model, is_error). Never raises."""
      if name not in tools:
          return f"unknown tool {name!r}", True
      func, schema = tools[name]
      try:
          return str(func(schema.model_validate(raw_args))), False
      except ValidationError as e:
          return f"invalid arguments: {e.errors()[0]['msg']}", True
      except (PermissionError, LookupError) as e:
          return f"{type(e).__name__}: {e}", True


  # test_tools.py    pytest -q    (no model needed: the tests send what a hijacked model might send)
  import pytest

  from tools import call_tool, get_invoice_unsafe, make_tools, read_file_unsafe


  @pytest.fixture
  def tools(tmp_path):
      (tmp_path / "alice").mkdir()
      (tmp_path / "bob").mkdir()
      (tmp_path / "alice" / "todo.md").write_text("buy milk")
      (tmp_path / "bob" / "secret.md").write_text("bob's secret")
      (tmp_path / "alice" / "link.md").symlink_to(tmp_path / "bob" / "secret.md")
      return make_tools("alice", tmp_path), tmp_path


  def test_the_unsafe_tools_do_whatever_they_are_told(tools):
      _, root = tools
      assert read_file_unsafe(str(root / "bob" / "secret.md")) == "bob's secret"
      assert get_invoice_unsafe("alice", "inv-2002")["total"] == 900


  def test_reads_own_note(tools):
      assert call_tool(tools[0], "read_note", {"name": "todo.md"}) == ("buy milk", False)


  @pytest.mark.parametrize("args", [
      {"name": "../bob/secret.md"},              # path traversal
      {"name": "/etc/passwd"},                   # absolute path
      {"name": "link.md"},                       # symlink that points outside
      {"name": "todo.md", "user": "bob"},        # smuggled extra argument
      {"name": 7},                               # wrong type
  ])
  def test_hostile_arguments_are_refused(tools, args):
      text, is_error = call_tool(tools[0], "read_note", args)
      assert is_error and "secret" not in text


  def test_another_users_invoice_looks_missing(tools):
      assert call_tool(tools[0], "get_invoice", {"invoice_id": "inv-1001"}) == (
          "{'invoice_id': 'inv-1001', 'total': 40}", False)
      assert call_tool(tools[0], "get_invoice", {"invoice_id": "inv-2002"}) == (
          "LookupError: no such invoice", True)


  def test_errors_do_not_reveal_server_paths(tools):
      text, is_error = call_tool(tools[0], "read_note", {"name": "nope.md"})
      assert is_error and text == "LookupError: no such note"

  # $ pytest -q
  # .........                                                                [100%]
  # 9 passed
guided_exercise: >
  Run `pytest -q` and read the five hostile argument sets: each one is something a hijacked model could send.
  In a Python shell, build the tools with a temporary folder and call `call_tool` with each of them to see the
  error text the model would receive. Then remove the two lines that check `path.is_relative_to(home)` and
  run the tests again: only the symlink case fails, because the file-name pattern already stops `..` and
  absolute paths, but a link inside the folder can still point outside it. Put the check back. Two layers
  that each catch something are better than one.
independent_exercise: >
  Add a tool `list_notes()` with an empty, strict argument model, and a tool `search_notes(query)` whose query
  is 1 to 50 characters and which only searches the session user's folder. Both must return at most 20
  results. Write tests that bob's notes never appear in alice's results, that `{"query": ""}` and
  `{"query": "x", "folder": "/"}` are refused, and that an unknown tool name is refused.
quiz:
  - id: q.secagent.1
    stem: Why should `get_invoice` take only `invoice_id`, and not a `user` argument?
    options: ["Fewer arguments are faster", "Pydantic cannot validate two fields", "The model could be told to name another user; the tool should use the logged-in user from the session instead", "Invoices do not have owners"]
    answer: 2
    explanation: Anything the model sends can be chosen by an attacker. Identity comes from the server, never from tool arguments.
  - id: q.secagent.2
    stem: What does `ConfigDict(extra="forbid", strict=True)` add to an argument model?
    options: ["It rejects fields that are not declared and values of the wrong type instead of quietly converting them", "It makes fields optional", "It encrypts the arguments", "It retries the tool"]
    answer: 0
    explanation: A smuggled `user` field or a number where a string belongs is refused, and the model gets a clear error.
  - id: q.secagent.3
    stem: The file name `link.md` passes the name pattern, but the file is a symlink to another user's folder. What stops the read?
    options: ["The pattern", "The model's instructions", "Nothing can", "Resolving the full path and checking it is still inside the user's folder with `is_relative_to`"]
    answer: 3
    explanation: "`resolve()` follows the link to its real location, which is then outside the allowed folder."
  - id: q.secagent.4
    stem: Why does the tool say "no such invoice" both for a missing invoice and for someone else's invoice?
    options: ["To save code", "So the answer does not reveal which invoice ids exist for other users", "Because both raise KeyError", "It is a bug"]
    answer: 1
    explanation: A different message for "exists but not yours" would let an attacker list other people's ids.
assignment: >
  Take an agent you have built (for example the one from the agent loop lesson) and list every tool with
  what it can read, change, send or spend. Rewrite the broadest one as one or more narrow tools with strict
  Pydantic arguments and a check bound to the session user, and add a parametrized test of hostile
  arguments like the one in this lesson.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## The tool is the boundary

The agent loop lesson kept tools in an allowlist and returned errors as results. That stops the model from
calling functions you never offered. This lesson is about the tools you do offer: assume each call was written
by an attacker, because after an injection it may have been. A tool should do one specific thing, take the
smallest arguments that thing needs, and check everything else itself.

## Strict arguments

A Pydantic model per tool turns the JSON arguments into checked values: required fields, types, lengths and
patterns, and `extra="forbid"` so nothing unexpected rides along. Patterns are an allowlist (a plain file
name, an id of a known shape), which is much stronger than trying to block bad characters. Validation errors
go back to the model as `is_error` results, so an honest model can correct itself and a hijacked one gets
nowhere.

## Bound to the user, confined to a place

Create the tools per request with the logged-in user captured inside them, so no argument can change whose
data is read. Confine file tools to a folder by resolving the final path, which follows `..` and symlinks,
and checking it is still inside. Return the same error for "missing" and "not yours", and keep server paths
out of error messages. Read-only tools are the default; the next lesson adds approval for tools that change
things.
