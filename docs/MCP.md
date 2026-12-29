# MCP server

There are two ways to get the ring's numbers without looking at the window.

## `mcp/` — the real server (current)

`~/OpenWork_Context_Ring/mcp/server.mjs` is a proper MCP server built on the
official `@modelcontextprotocol/sdk` (1.32.3). It replaces the hand-written
JSON-RPC of the old script and speaks both transports:

```bash
node mcp/server.mjs            # stdio
node mcp/server.mjs --http     # Streamable HTTP, 127.0.0.1:8798/mcp
```

On this machine it runs permanently as the user service `context-ring-mcp`
(`systemctl --user status context-ring-mcp`), health at
`http://127.0.0.1:8798/health`.

| Tool | Arguments | Returns |
| --- | --- | --- |
| `context_usage` | `session` (optional) | `used`, `limit`, `limit_source`, `percent`, `auto_compaction_at`, `until_auto_compaction`, last request, totals; default = most recently active session |
| `context_sessions` | `limit` (optional) | recent sessions with their current load |
| `context_limits` | `model` (optional) | windows from the app config and the local table, the compaction ratio, one resolved window |

Registration in OpenWork (project `opencode.json`, or via `ring/ensure_mcp.py`):

```json
"context-ring": {
  "type": "local",
  "command": ["node", "/home/sven/OpenWork_Context_Ring/mcp/server.mjs"],
  "enabled": true
}
```

Remote clients point at `http://127.0.0.1:8798/mcp` (`"type": "remote"`).
Details, notes and the smoke test: `mcp/README.md`, `mcp/test/smoke.mjs`.

## `ring/context_mcp.py` — the old script (superseded)

Kept for reference: stdio only, newline-delimited JSON-RPC written by hand, same
database access and limit resolution as `ring_helper.py`.

```bash
python3 ring/context_mcp.py     # stdio
```

## The UI is a separate consumer

`ring_helper.py` (HTTP 8799) feeds the ring in the window; nothing on the MCP
path depends on it, and the MCP server runs without the window patch.
