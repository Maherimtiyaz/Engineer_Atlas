---
id: lesson.ai.agents.mcp-servers
title: MCP and a tiny MCP server in Python
type: text
track: ai-engineering
topics: [MCP]
est_min: 50
objectives:
  - Explain what the Model Context Protocol standardises and the roles of host, client and server.
  - Write a small MCP server in Python with two tools and one resource using the official `mcp` package.
  - Connect to it from a Python client over stdio, list its tools and call them, and test it in-process with pytest.
prerequisites: [lesson.ai.agents.tool-calling, lesson.python.async.coroutines-and-the-loop]
real_world: >
  Without a standard, every AI app needs its own integration for every data source. With MCP, a team writes
  one server for its database, ticket system or docs, and any MCP-capable app (desktop assistants, coding
  tools, your own agent) can use it. Many companies now publish MCP servers for their products, so knowing
  how to build and test one is a practical skill.
visual: |
  host app (chat UI, IDE, your agent)
    │  contains
    ▼
  MCP client ──── JSON-RPC over stdio or HTTP ────► MCP server ("study-notes")
    │  list_tools()                                    tools:     search_notes, read_note
    │  call_tool("search_notes", {...})                resources: notes://index
    │  read_resource("notes://index")                  (your Python functions)
    ▼
  tools listed by MCP ──► tools=[...] in a Messages API call ──► model asks ──► client.call_tool(...)
visual_alt: >
  A host application contains an MCP client. The client talks JSON-RPC over stdio or HTTP to an MCP server
  called study-notes, which exposes two tools, search_notes and read_note, and a resource, notes://index,
  all backed by Python functions. The client can list tools, call a tool and read a resource. The listed
  tools can be passed to a Messages API call; when the model asks for one, the client calls it on the server.
visual_caption: Build the server once; any MCP client can discover and call its tools.
references:
  - {resource: yt-campusx-mcp, role: primary, note: "A full playlist on the Model Context Protocol: the client and server roles and building servers."}
  - {resource: python-asyncio-docs, role: secondary, note: "The MCP client is async. Read the 'Coroutines and Tasks' page if `async with` and `asyncio.run` still feel new."}
walkthrough: |
  # notes_server.py    pip install "mcp>=2"
  from mcp.server.mcpserver import MCPServer
  from mcp.server.mcpserver.exceptions import ToolError

  NOTES = {
      "tcp": "TCP opens a connection with a three-way handshake: SYN, SYN-ACK, ACK.",
      "gil": "The GIL lets only one thread run Python bytecode at a time.",
  }

  mcp = MCPServer("study-notes")


  @mcp.tool()
  def search_notes(query: str) -> list[str]:
      """Return the names of notes whose text contains the query (case-insensitive)."""
      q = query.lower()
      return [name for name, text in NOTES.items() if q in text.lower()]


  @mcp.tool()
  def read_note(name: str) -> str:
      """Return the full text of one note by its name."""
      if name not in NOTES:
          raise ToolError(f"no note called {name!r}")
      return NOTES[name]


  @mcp.resource("notes://index")
  def index() -> str:
      """The names of all notes, one per line."""
      return "\n".join(sorted(NOTES))


  if __name__ == "__main__":
      mcp.run()          # speaks MCP over stdin/stdout


  # try_client.py    python try_client.py    (starts the server as a subprocess and talks to it)
  import asyncio
  import sys

  from mcp import Client, StdioServerParameters


  async def main() -> None:
      server = StdioServerParameters(command=sys.executable, args=["notes_server.py"])
      async with Client(server) as client:
          tools = (await client.list_tools()).tools
          for tool in tools:
              print(tool.name, "-", tool.description)
          # The same list, in the shape the Messages API takes for `tools=`:
          tool_defs = [{"name": t.name, "description": t.description, "input_schema": t.input_schema}
                       for t in tools]
          print(tool_defs[0]["input_schema"]["required"])

          result = await client.call_tool("search_notes", {"query": "handshake"})
          print("search_notes ->", result.structured_content, "| error:", result.is_error)
          result = await client.call_tool("read_note", {"name": "nope"})
          print("read_note ->", result.content[0].text, "| error:", result.is_error)
          index = await client.read_resource("notes://index")
          print("notes://index ->", index.contents[0].text.split())


  asyncio.run(main())

  # $ python try_client.py
  # search_notes - Return the names of notes whose text contains the query (case-insensitive).
  # read_note - Return the full text of one note by its name.
  # ['query']
  # search_notes -> {'result': ['tcp']} | error: False
  # read_note -> Error executing tool read_note: no note called 'nope' | error: True
  # notes://index -> ['gil', 'tcp']
  # (the server also logs "Tool 'read_note' failed: ..." to stderr)


  # test_notes_server.py    run with: pytest -q
  import asyncio

  from mcp import Client

  from notes_server import mcp


  def call(name: str, args: dict):
      async def go():
          async with Client(mcp) as client:     # connects to the server object in-process
              return await client.call_tool(name, args)
      return asyncio.run(go())


  def test_search_finds_the_tcp_note():
      result = call("search_notes", {"query": "HANDSHAKE"})
      assert not result.is_error
      assert result.structured_content == {"result": ["tcp"]}


  def test_unknown_note_is_an_error_result_not_a_crash():
      result = call("read_note", {"name": "nope"})
      assert result.is_error
      assert "no note called 'nope'" in result.content[0].text

  # $ pytest -q test_notes_server.py
  # ..
  # 2 passed
guided_exercise: >
  In a fresh virtual environment run `pip install "mcp>=2" pytest` (this lesson uses version 2 of the
  package, where the server class is `MCPServer`), save the three files in one folder and run
  `python try_client.py`, then `pytest -q`. Notice that you never started the server yourself: the stdio
  client launched it as a subprocess and talked to it over its stdin and stdout. Next, call
  `client.call_tool("search_notes", {})` with no arguments. The result has `is_error` True and the text
  explains that the field `query` is required: the server checks arguments against the schema it built
  from your type hints. Finally add a third tool, `count_notes() -> int`, and run the client again to see
  it listed without any change to the client.
independent_exercise: >
  Combine this lesson with the previous one. Write `mcp_agent.py` that starts the notes server, converts its
  tools into Messages API tool definitions (as `try_client.py` already does), and runs the agent loop,
  sending each tool_use request to `client.call_tool` and returning the text of the result, with
  `is_error` copied across. Test it offline by faking the Anthropic API with `httpx2.MockTransport` and
  connecting the MCP client to the server object in-process, as `test_notes_server.py` does.
quiz:
  - id: q.agent.9
    stem: What problem does MCP solve?
    options: ["It trains models on your data", "It replaces JSON Schema", "It makes models run offline", "It gives one standard way for apps to expose tools, resources and prompts to any AI client"]
    answer: 3
    explanation: One server, many clients, instead of a custom integration for every pair of app and data source.
  - id: q.agent.10
    stem: "In `try_client.py`, who starts the `notes_server.py` process?"
    options: ["You, in a second terminal", "The stdio client, which launches it as a subprocess and talks over stdin and stdout", "The Anthropic API", "pytest"]
    answer: 1
    explanation: With the stdio transport the client owns the server process. Remote servers use HTTP instead.
  - id: q.agent.11
    stem: Where does the input schema of the `search_notes` tool come from?
    options: ["The MCP server builds it from the function's type hints and the docstring becomes the description", "You write it by hand in JSON", "The model invents it", "It is downloaded from a registry"]
    answer: 0
    explanation: That is why typed parameters and clear docstrings matter. The schema is also used to reject bad arguments.
  - id: q.agent.12
    stem: A tool raises `ToolError("no note called 'nope'")`. What does the client receive?
    options: ["A crashed connection", "An empty successful result", "A result with is_error True and the message as text, which can be passed to the model", "A Python traceback"]
    answer: 2
    explanation: Anticipated failures become error results, so an agent can read them and try again.
assignment: >
  Write an MCP server over a real data source of yours (a SQLite file or a folder of notes) with two
  read-only tools and one resource, plus pytest tests that connect in-process and cover a normal call, a
  missing argument and an anticipated error.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What MCP is

The Model Context Protocol is an open standard for connecting AI applications to tools and data. A
**host** (a chat app, an IDE, your own agent) runs an **MCP client**, which connects to an **MCP server**.
A server offers **tools** (functions the model can ask to run), **resources** (data the app can read,
named by a URI) and **prompts** (reusable templates). Messages are JSON-RPC, sent over stdio for a local
subprocess or over HTTP for a remote server.

## A server in a few lines

The official Python package `mcp` provides `MCPServer`. Decorate a typed function with `@mcp.tool()` and
it becomes a tool: the name comes from the function, the description from the docstring and the input
schema from the type hints. Raise `ToolError` for failures you expect, so the client gets a clear error
result. `mcp.run()` serves over stdio. The package changes quickly, so pin the major version you tested
with.

## Using it from an agent

MCP does not call the model; it only delivers tools. An agent lists the server's tools, converts each to a
Messages API tool definition (name, description, input schema) and runs the usual loop. When the model asks
for a tool, the agent calls `call_tool` on the MCP client and returns the result as a `tool_result`. All
the safety rules from the agent loop still apply, and an MCP server from someone else is code you are
choosing to trust, so read what its tools can do before connecting it.
