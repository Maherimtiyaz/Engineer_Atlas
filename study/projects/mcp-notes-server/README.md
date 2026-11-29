# My first MCP server: study notes

A tiny MCP server with three tools (`add_note`, `search_notes`, `list_topics`) that
stores notes in `notes.json`. Tested with the official Python SDK **mcp 2.3.0**.

> Most YouTube tutorials use the old SDK name `from mcp.server.fastmcp import FastMCP`.
> In SDK 2.x it is `from mcp.server import MCPServer`. The rest (`@mcp.tool()`,
> `mcp.run(transport="stdio")`) is the same.

## Run it

```bash
uv init mcp-notes && cd mcp-notes
uv add "mcp[cli]"
# copy notes_server.py and test_client.py into this folder
uv run test_client.py          # starts the server, lists tools, adds and searches a note
uv run mcp dev notes_server.py # opens the MCP Inspector in your browser
```

## Connect it to Claude Desktop

Add to `claude_desktop_config.json` (Settings → Developer → Edit Config), with your real path:

```json
{
  "mcpServers": {
    "study-notes": {
      "command": "uv",
      "args": ["--directory", "/ABSOLUTE/PATH/TO/mcp-notes", "run", "notes_server.py"]
    }
  }
}
```

Restart Claude Desktop, then ask: "Save a note under MCP: servers expose tools, resources and prompts."

## Rule that breaks most first servers

A stdio server talks JSON-RPC over stdout. **Never `print()`**: it corrupts the
messages. Use `logging` (it writes to stderr), as the server does.
