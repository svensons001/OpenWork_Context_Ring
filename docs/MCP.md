# MCP server

`ring/context_mcp.py` exposes the same numbers as a **Model Context Protocol** server, so
an agent can ask for the context state instead of reading the UI.

```bash
python3 ring/context_mcp.py     # stdio, newline-delimited JSON-RPC 2.0
```

It shares the database access and limit resolution with `ring_helper.py`
(`import ring_helper`), so both always agree.

## Tools

| Tool | Arguments | Returns |
| --- | --- | --- |
| `context_usage` | `session` (optional) | `used`, `limit`, `pct`, `remaining`, `until_auto_compaction`, `limit_source` for that session; default = most recent session |
| `context_sessions` | `limit` (optional) | recent sessions with their current load |

## Registration in OpenWork

Add it under **Extensions → MCPs** as a local server:

| Field | Value |
| --- | --- |
| Name | `context-ring` |
| Command | `python3` |
| Arguments | `/home/<user>/OpenWork_Context_Ring/ring/context_mcp.py` |

Writing the entry only into `~/.config/openwork/runtime-opencode-config.json` does **not**
survive a restart — the app rewrites that file. Use the app's MCP screen, or register the
server in your agent's own MCP configuration.

## Checking it by hand

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | python3 ring/context_mcp.py
```

You should see a JSON-RPC answer containing `context_usage` and `context_sessions`.
`tests/smoke.sh` runs exactly this.
