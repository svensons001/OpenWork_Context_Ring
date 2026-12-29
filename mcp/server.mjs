#!/usr/bin/env node
/**
 * Context ring — a real MCP server for OpenWork/OpenCode context usage.
 *
 *   node server.mjs                 # stdio (for an app that spawns it)
 *   node server.mjs --http          # Streamable HTTP on 127.0.0.1:8798/mcp
 *   node server.mjs --http --port 9000 --host 0.0.0.0
 *
 * Tools: context_usage, context_sessions, context_limits.
 * Data comes from the engine database, read-only. Nothing is written.
 */
import { createServer as createHTTPServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { contextFor, limitsFor, listSessions, dbPath } from "./lib/store.mjs";

const VERSION = "0.1.0";

const asText = (data) => ({
  content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  structuredContent: data,
});

/** Build one server instance. Each transport needs its own. */
function buildServer() {
  const server = new McpServer(
    { name: "context-ring", version: VERSION },
    {
      instructions:
        "Live context-window usage of the OpenWork/OpenCode engine read from its database. " +
        "Call context_usage before a long task to see how much room is left in a session, " +
        "context_sessions to find the busiest recent sessions, and context_limits to explain " +
        "where a model's window came from. `used` counts input + cache read + cache write of " +
        "the last assistant request; the engine compacts at auto_compaction_at.",
    },
  );

  server.registerTool(
    "context_usage",
    {
      title: "Context usage of a session",
      description:
        "Context-window load of one session (default: the most recently active one): tokens used, " +
        "window limit and its source, percent, when auto-compaction is due and how much room is left.",
      inputSchema: { session: z.string().optional().describe("Session id (ses_…); omit for the newest") },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ session }) => asText(contextFor(session)),
  );

  server.registerTool(
    "context_sessions",
    {
      title: "Recent sessions by load",
      description: "Recent sessions with their current context load, newest activity first.",
      inputSchema: {
        limit: z.number().int().min(1).max(50).optional().describe("How many sessions (default 10)"),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ limit }) => asText(listSessions(limit)),
  );

  server.registerTool(
    "context_limits",
    {
      title: "Known context windows",
      description:
        "Context windows known from the app configuration and the local table, the compaction " +
        "ratio, and the resolved window for one model when you pass model.",
      inputSchema: {
        model: z.string().optional().describe("Model id to resolve, e.g. deepseek-v4.1-flash"),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ model }) => asText(limitsFor(model)),
  );

  return server;
}

function argValue(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const wantsHTTP = process.argv.includes("--http") || process.env.RING_MCP_HTTP === "1";

if (!wantsHTTP) {
  const server = buildServer();
  await server.connect(new StdioServerTransport());
} else {
  const host = argValue("host", "127.0.0.1");
  const port = Number(argValue("port", process.env.RING_MCP_PORT || 8798));

  const http = createHTTPServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");

    if (req.method === "OPTIONS") {
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, name: "context-ring", version: VERSION, database: dbPath }));
      return;
    }
    if (url.pathname !== "/mcp" && url.pathname !== "/") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "not_found", endpoints: ["/mcp", "/health"] }));
      return;
    }

    let body;
    if (req.method === "POST") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        body = raw ? JSON.parse(raw) : undefined;
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }));
        return;
      }
    }

    // Stateless: a fresh server + transport per request, torn down with the response.
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: String(error) }, id: null }));
      }
    }
  });

  http.listen(port, host, () => {
    process.stderr.write(`context-ring MCP (http) on http://${host}:${port}/mcp — db ${dbPath}\n`);
  });
}
