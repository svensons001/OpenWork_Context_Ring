#!/usr/bin/env python3
"""Context helper for the patched OpenWork copy.

Serves the context ring and its details panel. Reads the OpenCode engine
database strictly read-only.

  GET /usage?session=<id>    minimal values for the ring
  GET /context?session=<id>  full breakdown for the details panel
  POST /report               logs JSON from the renderer (diagnostics only)
"""
from __future__ import annotations

import json
import os
import sqlite3
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

DB = os.environ.get(
    "OPENWORK_DB", os.path.expanduser("~/.local/share/opencode/opencode.db")
)
LOG = os.environ.get(
    "RING_LOG", os.path.join(os.path.dirname(os.path.abspath(__file__)), "ring.log")
)
PORT = int(os.environ.get("RING_PORT", "8799"))

# Model context windows in tokens. Default is 1M.
LIMITS = {
    "deepseek-v4.1-flash": 1_000_000,
    "glm-5.4": 1_000_000,
    "glm-5.3-flash": 1_000_000,
    "kimi-k3.1-pro": 1_000_000,
    "mistral-large-4": 1_000_000,
    "minimax-m3.1-flash": 1_000_000,
    "mimo-v2.6-pro": 1_000_000,
    "mimo-v2.6-flash": 1_000_000,
    "beam": 1_000_000,
    "ergo": 1_000_000,
    "muse-spark-open": 1_000_000,
}
DEFAULT_LIMIT = 1_000_000


def log(message: str) -> None:
    with open(LOG, "a", encoding="utf-8") as handle:
        handle.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {message}\n")


def query(sql: str, params: tuple = ()) -> list[sqlite3.Row]:
    conn = sqlite3.connect(f"file:{DB}?mode=ro", uri=True, timeout=3)
    try:
        conn.row_factory = sqlite3.Row
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


def context_for(session_id: str) -> dict:
    session = query(
        "select title, model, tokens_input, tokens_output, tokens_reasoning, "
        "tokens_cache_read, tokens_cache_write, cost, time_created, time_updated "
        "from session_v2 where id = ?",
        (session_id,),
    )
    if not session:
        return {"error": "session_not_found", "session": session_id}

    row = session[0]
    model_id = provider_id = None
    try:
        model = json.loads(row["model"] or "{}")
        model_id = model.get("id")
        provider_id = model.get("providerID")
    except Exception:  # noqa: BLE001
        pass

    last = None
    for message in query(
        "select data from session_message where session_id = ? and type = 'assistant' "
        "order by seq desc limit 6",
        (session_id,),
    ):
        try:
            tokens = json.loads(message["data"]).get("tokens") or {}
        except Exception:  # noqa: BLE001
            continue
        if tokens.get("input") is None:
            continue
        cache = tokens.get("cache") or {}
        candidate = {
            "input": int(tokens.get("input") or 0),
            "output": int(tokens.get("output") or 0),
            "reasoning": int(tokens.get("reasoning") or 0),
            "cache_read": int(cache.get("read") or 0),
            "cache_write": int(cache.get("write") or 0),
        }
        candidate["used"] = candidate["input"] + candidate["cache_read"] + candidate["cache_write"]
        if candidate["used"] > 0:
            last = candidate
            break

    counts = {}
    for entry in query(
        "select type, count(*) as n from session_message where session_id = ? group by type",
        (session_id,),
    ):
        counts[entry["type"]] = entry["n"]

    limit = LIMITS.get(model_id or "", DEFAULT_LIMIT)
    used = last["used"] if last else None
    # The engine compacts automatically at roughly 84 % of the window.
    auto_at = int(limit * 0.84)
    until_auto = max(0, auto_at - used) if used else None
    return {
        "session": session_id,
        "title": row["title"],
        "provider": provider_id,
        "model": model_id,
        "used": used,
        "limit": limit,
        "pct": round(used / limit * 100, 1) if used else None,
        "auto_at": auto_at,
        "until_auto": until_auto,
        "last": last,
        "totals": {
            "input": row["tokens_input"],
            "output": row["tokens_output"],
            "reasoning": row["tokens_reasoning"],
            "cache_read": row["tokens_cache_read"],
            "cache_write": row["tokens_cache_write"],
            "cost": row["cost"],
        },
        "counts": counts,
        "time_created": row["time_created"],
        "time_updated": row["time_updated"],
        "server_time": int(time.time() * 1000),
    }


class Handler(BaseHTTPRequestHandler):
    def _send(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path not in ("/usage", "/context"):
            self._send({"error": "not_found"}, 404)
            return
        session_id = (parse_qs(parsed.query).get("session") or [""])[0]
        if not session_id:
            self._send({"error": "missing_session"}, 400)
            return
        try:
            data = context_for(session_id)
        except Exception as error:  # noqa: BLE001
            log(f"context error: {error}")
            self._send({"error": str(error)}, 500)
            return
        if parsed.path == "/usage":
            data = {key: data.get(key) for key in ("session", "model", "used", "limit", "pct")}
        self._send(data)

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode("utf-8", "replace") if length else "{}"
        try:
            payload = json.loads(body)
        except Exception:  # noqa: BLE001
            payload = {"raw": body[:500]}
        log(f"report {json.dumps(payload, ensure_ascii=False)[:4000]}")
        self._send({"ok": True})

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.end_headers()

    def log_message(self, *_args) -> None:
        return


if __name__ == "__main__":
    log(f"helper starting on 127.0.0.1:{PORT} db={DB}")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
