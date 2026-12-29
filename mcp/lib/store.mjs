/**
 * Data layer for the context ring MCP server.
 *
 * Reads the OpenCode engine database strictly read-only and resolves the
 * context window of a session the same way the ring UI does: the engine's own
 * provider configuration wins, then `limits.json`, then a family pattern.
 */
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const HERE = new URL(".", import.meta.url).pathname;

export const dbPath =
  process.env.OPENWORK_DB || join(homedir(), ".local/share/opencode/opencode.db");

const limitsFile = process.env.RING_LIMITS_FILE || join(HERE, "../ring/limits.json");

const configCandidates = [
  process.env.OPENWORK_CONFIG,
  join(homedir(), ".config/openwork/opencode-v2/state/config/opencode.json"),
  join(homedir(), ".config/opencode/opencode.json"),
  join(homedir(), ".local/share/opencode/opencode.json"),
].filter(Boolean);

/* Model windows measured for the local setup. Overridden by limits.json. */
const TABLE = {
  "deepseek-v4.1-flash": 1_000_000,
  "glm-5.4": 1_000_000,
  "glm-5.3-flash": 1_000_000,
  "kimi-k3.1-pro": 1_000_000,
  "mistral-large-4": 1_000_000,
  "minimax-m3.1-flash": 1_000_000,
  "mimo-v2.6-pro": 1_000_000,
  "mimo-v2.6-flash": 1_000_000,
  beam: 1_000_000,
  ergo: 1_000_000,
  "muse-spark-open": 1_000_000,
};

let defaults = { limit: 131_072, ratio: 0.85, patterns: [] };

function loadLimitsFile() {
  try {
    const data = JSON.parse(readFileSync(limitsFile, "utf8"));
    for (const [name, value] of Object.entries(data.exact ?? {})) {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) TABLE[name] = n;
    }
    defaults.patterns = (data.patterns ?? [])
      .map(([name, value]) => [String(name).toLowerCase(), Number(value)])
      .filter(([, value]) => value > 0);
    if (Number(data.default) > 0) defaults.limit = Number(data.default);
    const ratio = Number(data.compactionRatio);
    if (ratio >= 0.5 && ratio <= 0.99) defaults.ratio = ratio;
  } catch {
    /* limits.json is optional */
  }
}
loadLimitsFile();

let configCache = { stamp: 0, limits: {} };

function configuredLimits() {
  const paths = configCandidates.filter((path) => {
    try {
      statSync(path);
      return true;
    } catch {
      return false;
    }
  });
  const stamp = paths.reduce((max, path) => Math.max(max, statSync(path).mtimeMs), 0);
  if (configCache.stamp === stamp) return configCache.limits;

  const limits = {};
  for (const path of paths) {
    let config;
    try {
      config = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      continue;
    }
    for (const [providerID, provider] of Object.entries(config.providers ?? {})) {
      for (const [key, entry] of Object.entries(provider?.models ?? {})) {
        const raw = entry?.limit?.context ?? entry?.contextWindow;
        const context = Number(raw);
        if (!Number.isFinite(context) || context <= 0) continue;
        const modelID = entry?.modelID || key.split("/").pop() || key;
        for (const name of new Set([modelID, key, key.split("/").pop()])) {
          if (!name) continue;
          limits[name] = context;
          limits[`${providerID}/${name}`] = context;
        }
        limits[`${providerID}/${modelID}`] = context;
      }
    }
  }
  configCache = { stamp, limits };
  return limits;
}

export function resolveLimit(providerID, modelID) {
  const configured = configuredLimits();
  for (const key of [`${providerID}/${modelID}`, modelID]) {
    if (key && key !== "undefined/undefined" && key in configured) {
      return { limit: configured[key], source: "config" };
    }
  }
  const bare = modelID?.split(":")[0];
  for (const key of [modelID, bare]) {
    if (key && key in TABLE) return { limit: TABLE[key], source: "table" };
  }
  const needle = String(modelID ?? "").toLowerCase();
  for (const [family, value] of defaults.patterns) {
    if (family && needle.includes(family)) return { limit: value, source: "pattern" };
  }
  return { limit: defaults.limit, source: "default" };
}

function open() {
  return new DatabaseSync(dbPath, { readOnly: true });
}

function rows(sql, params = []) {
  const db = open();
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

function latestSessionID() {
  const row = rows(
    "select session_id, max(time_updated) as t from session_message " +
      "where type = 'assistant' group by session_id order by t desc limit 1",
  )[0];
  return row?.session_id ?? null;
}

export function contextFor(requested) {
  const sessionID = requested || latestSessionID();
  if (!sessionID) return { error: "no_sessions" };

  const session = rows(
    "select title, model, tokens_input, tokens_output, tokens_reasoning, " +
      "tokens_cache_read, tokens_cache_write, cost, time_created, time_updated " +
      "from session_v2 where id = ?",
    [sessionID],
  )[0];
  if (!session) return { error: "session_not_found", session: sessionID };

  let modelID = null;
  let providerID = null;
  try {
    const model = JSON.parse(session.model || "{}");
    modelID = model.id ?? null;
    providerID = model.providerID ?? null;
  } catch {
    /* keep nulls */
  }

  let last = null;
  for (const message of rows(
    "select data from session_message where session_id = ? and type = 'assistant' " +
      "order by seq desc limit 6",
    [sessionID],
  )) {
    let tokens;
    try {
      tokens = JSON.parse(message.data)?.tokens;
    } catch {
      continue;
    }
    if (!tokens || tokens.input === undefined || tokens.input === null) continue;
    const cache = tokens.cache ?? {};
    const candidate = {
      input: Number(tokens.input) || 0,
      output: Number(tokens.output) || 0,
      reasoning: Number(tokens.reasoning) || 0,
      cache_read: Number(cache.read) || 0,
      cache_write: Number(cache.write) || 0,
    };
    candidate.used = candidate.input + candidate.cache_read + candidate.cache_write;
    if (candidate.used > 0) {
      last = candidate;
      break;
    }
  }

  const counts = {};
  for (const entry of rows(
    "select type, count(*) as n from session_message where session_id = ? group by type",
    [sessionID],
  )) {
    counts[entry.type] = entry.n;
  }

  const { limit, source } = resolveLimit(providerID, modelID);
  const used = last?.used ?? null;
  const autoAt = Math.round(limit * defaults.ratio);
  return {
    session: sessionID,
    title: session.title,
    provider: providerID,
    model: modelID,
    used,
    limit,
    limit_source: source,
    percent: used === null ? null : Math.round((used / limit) * 1000) / 10,
    auto_compaction_at: autoAt,
    until_auto_compaction: used === null ? null : Math.max(0, autoAt - used),
    last_request: last,
    totals: {
      input: session.tokens_input,
      output: session.tokens_output,
      reasoning: session.tokens_reasoning,
      cache_read: session.tokens_cache_read,
      cache_write: session.tokens_cache_write,
      cost: session.cost,
    },
    counts,
    time_created: session.time_created,
    time_updated: session.time_updated,
    server_time: Date.now(),
  };
}

export function listSessions(limit = 10) {
  const recent = rows(
    "select session_id, max(time_updated) as t from session_message " +
      "where type = 'assistant' group by session_id order by t desc limit ?",
    [Math.max(1, Math.min(Number(limit) || 10, 50))],
  );
  return {
    count: recent.length,
    sessions: recent.map((entry) => {
      const data = contextFor(entry.session_id);
      return {
        session: entry.session_id,
        title: data.title,
        model: data.model,
        used: data.used,
        limit: data.limit,
        percent: data.percent,
        until_auto_compaction: data.until_auto_compaction,
        updated_at: entry.t,
      };
    }),
  };
}

export function limitsFor(modelID) {
  const configured = configuredLimits();
  if (modelID) {
    return { model: modelID, ...resolveLimit(null, modelID) };
  }
  return {
    default_limit: defaults.limit,
    compaction_ratio: defaults.ratio,
    auto_compaction_at_default: Math.round(defaults.limit * defaults.ratio),
    from_config: configured,
    from_table: TABLE,
    patterns: defaults.patterns,
    limits_file: limitsFile,
    database: dbPath,
  };
}
