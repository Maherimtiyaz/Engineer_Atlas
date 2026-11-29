"""Test the server without any AI: start it, list tools, add a note, search it."""
import asyncio, sys
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
async def main():
    params=StdioServerParameters(command=sys.executable,args=["notes_server.py"])
    async with stdio_client(params) as (r,w):
        async with ClientSession(r,w) as s:
            if hasattr(s,"initialize"): 
                try: await s.initialize()
                except Exception as e: print("init:",e)
            tools=await s.list_tools(); print("TOOLS:",[t.name for t in tools.tools])
            res=await s.call_tool("add_note",{"topic":"MCP","text":"An MCP server exposes tools over JSON-RPC."}); print("ADD:",res.content[0].text)
            res=await s.call_tool("search_notes",{"query":"json"}); print("SEARCH:",res.content[0].text)
asyncio.run(main())
