# Context ring — MCP server

A standalone MCP server that answers "how full is the context of that session?".
It replaces the hand-rolled JSON-RPC of `ring/context_mcp.py` with the official
`@modelcontextprotocol/sdk` and speaks **stdio** (for apps that spawn it) and
**Streamable HTTP** (for apps that connect to a URL).

Data source is the engine database (`~/.local/share/opencode/opencode.db`), opened
**read-only**. Nothing is written, no telemetry, no network out.

## Start

```bash
cd ~/OpenWork_Context_Ring/mcp
npm install                    # once

node server.mjs                # stdio, for an MCP client that spawns it
node server.mjs --http         # Streamable HTTP on 127.0.0.1:8798/mcp
node server.mjs --http --port 9000 --host 0.0.0.0
```

On this machine an always-on HTTP endpoint runs as a user service:

```bash
systemctl --user status context-ring-mcp     # 127.0.0.1:8798
systemctl --user restart context-ring-mcp
systemctl --user disable --now context-ring-mcp   # to remove it
```

Health check: `curl -s 127.0.0.1:8798/health`

## Tools

| Tool | Arguments | Returns |
| --- | --- | --- |
| `context_usage` | `session?` | `used`, `limit`, `limit_source`, `percent`, `auto_compaction_at`, `until_auto_compaction`, last request, totals. Default: the most recently active session |
| `context_sessions` | `limit?` (1–50, default 10) | recent sessions with their current load |
| `context_limits` | `model?` | windows from the app config and the local table, the compaction ratio, and the resolved window for one model |

All three are read-only and idempotent.

`used` is the engine's own accounting from the last assistant request:
`input + cache.read + cache.write`. The engine compacts at
`auto_compaction_at = limit × compactionRatio` (measured: 84.7–89.1 %).

## Register in a client

OpenWork / OpenCode — `opencode.json`, local (stdio):

```json
"context-ring": {
  "type": "local",
  "command": ["node", "/home/sven/OpenWork_Context_Ring/mcp/server.mjs"],
  "enabled": true
}
```

Remote clients (Artificial Persona, Clowy, ChatGPT via a connector, another
machine) use the HTTP transport instead:

```json
"context-ring": { "type": "remote", "url": "http://127.0.0.1:8798/mcp" }
```

Exposed over the LAN only when you start it with `--host 0.0.0.0`; there is no
authentication, so keep it on loopback unless the network is trusted.

## Layout

| Path | What |
| --- | --- |
| `server.mjs` | entry: tool registration, stdio or HTTP, `/health` |
| `lib/store.mjs` | read-only database access, limit resolution, compaction ratio |
| `test/smoke.mjs` | handshake, `tools/list`, one call per tool (`node test/smoke.mjs`) |

## Notes

* One `McpServer` can only be bound to one transport, so the HTTP mode builds a
  fresh server + transport per request (stateless, `sessionIdGenerator: undefined`)
  and tears both down when the response closes.
* stdio mode writes nothing to stdout except JSON-RPC; the SQLite
  "experimental" warning goes to stderr.
* Limits come from the app's provider config first (`limit.context` /
  `contextWindow`), then `../ring/limits.json`, then a family pattern, then the
  default 131 072 — the same order as the ring UI, so both always agree.
* `ring_helper.py` (HTTP 8799) stays: the ring UI in the window polls it.
  `ring/context_mcp.py` is superseded by this server and only kept for reference.
