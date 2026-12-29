#!/usr/bin/env node
/**
 * Smoke test: start the MCP server over stdio, do the handshake, list the
 * tools and call each one. Exits non-zero on the first failure.
 *
 *   node test/smoke.mjs
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const server = spawn(process.execPath, [join(here, "..", "server.mjs")], {
  stdio: ["pipe", "pipe", "pipe"],
});

const waiters = new Map();
let buffer = "";
server.stdout.on("data", (chunk) => {
  buffer += chunk.toString("utf8");
  let index;
  while ((index = buffer.indexOf("\n")) > -1) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }
    const waiter = waiters.get(message.id);
    if (waiter) {
      waiters.delete(message.id);
      waiter(message);
    }
  }
});
server.stderr.on("data", () => {});

let nextId = 1;
const request = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => reject(new Error(`timeout: ${method}`)), 10_000);
    waiters.set(id, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(`${method}: ${JSON.stringify(message.error)}`));
      else resolve(message.result);
    });
    server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });

const notify = (method, params) =>
  server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);

const fail = (message) => {
  console.error(`FAIL ${message}`);
  server.kill();
  process.exit(1);
};

const init = await request("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "smoke", version: "0" },
});
if (init.serverInfo?.name !== "context-ring") fail("unexpected serverInfo");
console.log(`ok   initialize (${init.serverInfo.name} ${init.serverInfo.version})`);
notify("notifications/initialized");

const { tools } = await request("tools/list", {});
const names = tools.map((tool) => tool.name).sort();
for (const expected of ["context_limits", "context_sessions", "context_usage"]) {
  if (!names.includes(expected)) fail(`tool missing: ${expected}`);
}
console.log(`ok   tools/list (${names.join(", ")})`);

const usage = await request("tools/call", { name: "context_usage", arguments: {} });
const usageText = usage.content?.[0]?.text;
if (!usageText) fail("context_usage returned no text");
const usageData = JSON.parse(usageText);
if (usageData.error) fail(`context_usage: ${usageData.error}`);
if (typeof usageData.limit !== "number" || usageData.used === undefined) fail("context_usage incomplete");
console.log(
  `ok   context_usage (${usageData.session} ${usageData.percent ?? "?"}% of ${usageData.limit})`,
);

const sessions = JSON.parse(
  (await request("tools/call", { name: "context_sessions", arguments: { limit: 3 } })).content[0].text,
);
if (!Array.isArray(sessions.sessions) || sessions.sessions.length === 0) fail("context_sessions empty");
console.log(`ok   context_sessions (${sessions.count} sessions)`);

const limits = JSON.parse(
  (await request("tools/call", { name: "context_limits", arguments: {} })).content[0].text,
);
if (typeof limits.compaction_ratio !== "number") fail("context_limits incomplete");
console.log(`ok   context_limits (ratio ${limits.compaction_ratio})`);

server.kill();
console.log("SMOKE: ok");
