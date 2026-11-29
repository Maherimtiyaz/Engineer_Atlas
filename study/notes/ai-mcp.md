# MCP

Compiled from the daily plans. Add your own notes under each day.

## 2026-11-29

```
# MCP — Day 1: what it is and my first server
Date: 2026-11-29

## What MCP is
A standard protocol that lets an AI app (the HOST, e.g. Claude Desktop) connect to
external programs (SERVERS) through a CLIENT inside the host. Like USB-C for AI tools:
one standard plug instead of a custom integration per app.

## What a server can offer
- Tools: functions the model can call (with your approval), e.g. add_note
- Resources: data the app can read, like files
- Prompts: reusable prompt templates

## How it talks
- JSON-RPC messages (structured JSON requests and responses)
- Transport: stdio (local program, stdin/stdout) or HTTP (remote server)
- The current spec (2026-07-28) is stateless: no handshake or session needed

## Python SDK 2.x
from mcp.server import MCPServer        (old tutorials: FastMCP)
@mcp.tool() -> type hints = input schema, docstring = description
mcp.run(transport="stdio")
Never print() in a stdio server; use logging (stderr)

## What I built
- Tools: add_note / search_notes / list_topics / (my own) delete_note
- Tested with: test_client.py ___  Inspector ___  Claude Desktop ___

## DSA warm-up
LeetCode 217 Contains Duplicate: hash set -> O(n) time, O(n) space. Solved? ___

## Questions
-
```
