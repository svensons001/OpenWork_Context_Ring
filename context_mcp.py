#!/usr/bin/env python3
"""MCP server: exposes the context-window numbers of the local OpenWork engine.

Transport: stdio, newline-delimited JSON-RPC 2.0 (MCP spec).

Tools
  context_usage     one session (or the most recent one): used / limit / percent
  context_sessions  recent sessions with their current load

Reads ~/.local/share/opencode/opencode.db strictly read-only and resolves the
model window from the app configuration, then the built-in table, then a
default - the same order the HTTP helper uses.
"""
from __future__ import annotations

import json
import os
import sqlite3
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ring_helper as ring  # noqa: E402  (same limit resolution and DB access)


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(f"file:{ring.DB}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def latest_session(conn: sqlite3.Connection) -> str | None:
    row = conn.execute(
        "select session_id, max(time_updated) as t from session_message "
        "where type = 'assistant' group by session_id order by t desc limit 1"
    ).fetchone()
    return row["session_id"] if row else None


def session_rows(conn: sqlite3.Connection, limit: int) -> list[sqlite3.Row]:
    return conn.execute(
        "select session_id, max(time_updated) as t from session_message "
        "where type = 'assistant' group by session_id order by t desc limit ?",
        (limit,),
    ).fetchall()


def describe(session_id: str) -> dict:
    data = ring.context_for(session_id)
    if data.get("error"):
        return data
    return {
        "session": data["session"],
        "title": data.get("title"),
        "provider": data.get("provider"),
        "model": data.get("model"),
        "used": data.get("used"),
        "limit": data.get("limit"),
        "limit_source": data.get("limit_source"),
        "percent": data.get("pct"),
        "until_auto_compaction": data.get("until_auto"),
        "auto_compaction_at": data.get("auto_at"),
        "last_request": data.get("last"),
    }


def text_result(payload: dict) -> dict:
    return {
        "content": [
            {
                "type": "text",
                "text": json.dumps(payload, ensure_ascii=False, indent=2),
            }
        ]
    }


TOOLS = [
    {
        "name": "context_usage",
        "description": (
            "How full the model context is right now: used tokens, the model window, "
            "the percentage, and how many tokens remain until the engine compacts. "
            "Without a session argument the most recent session is used."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "session": {
                    "type": "string",
                    "description": "Session id (ses_...). Omit for the most recent session.",
                }
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "context_sessions",
        "description": "Recent sessions with their current context load.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "limit": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 20,
                    "description": "How many sessions to list (default 5).",
                }
            },
            "additionalProperties": False,
        },
    },
]


def call_tool(name: str, args: dict) -> dict:
    conn = connect()
    try:
        if name == "context_usage":
            session_id = (args.get("session") or "").strip() or latest_session(conn)
            if not session_id:
                return text_result({"error": "no session with assistant messages found"})
            return text_result(describe(session_id))

        if name == "context_sessions":
            count = int(args.get("limit") or 5)
            out = []
            for row in session_rows(conn, count):
                info = describe(row["session_id"])
                if info.get("error"):
                    continue
                out.append({k: info.get(k) for k in ("session", "title", "model", "used", "limit", "percent")})
            return text_result({"sessions": out})

        return {"isError": True, "content": [{"type": "text", "text": f"unknown tool: {name}"}]}
    finally:
        conn.close()


def handle(message: dict) -> dict | None:
    method = message.get("method")
    msg_id = message.get("id")

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "protocolVersion": "2025-06-18",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "context-ring", "version": "0.1.0"},
            },
        }
    if method in ("notifications/initialized", "initialized"):
        return None
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        params = message.get("params") or {}
        try:
            result = call_tool(params.get("name") or "", params.get("arguments") or {})
        except Exception as error:  # noqa: BLE001
            result = {"isError": True, "content": [{"type": "text", "text": f"{error}"}]}
        return {"jsonrpc": "2.0", "id": msg_id, "result": result}
    if method == "ping":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {}}
    if msg_id is None:
        return None
    return {
        "jsonrpc": "2.0",
        "id": msg_id,
        "error": {"code": -32601, "message": f"method not found: {method}"},
    }


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            continue
        reply = handle(message)
        if reply is not None:
            sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
