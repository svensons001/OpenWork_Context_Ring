#!/usr/bin/env bash
# Smoke test for the context ring: syntax, MCP handshake, helper health.
# Safe to run while the app is open; reads only, starts nothing that stays.
set -uo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
HELPER_URL="${HELPER_URL:-http://127.0.0.1:8799}"
fail=0

ok()  { printf '  ok    %s\n' "$*"; }
bad() { printf '  FAIL  %s\n' "$*"; fail=1; }
warn(){ printf '  warn  %s\n' "$*"; }

echo "== 1. JavaScript syntax"
if command -v node >/dev/null 2>&1; then
  if node --check "$HERE/ring/ring.js"; then ok "ring/ring.js parses"; else bad "ring/ring.js"; fi
else
  bad "node fehlt, Syntaxpruefung nicht moeglich"
fi

echo "== 2. Python syntax"
PYCACHE="$HERE/work/pycache"
mkdir -p "$PYCACHE"
for f in "$HERE/ring/ring_helper.py" "$HERE/ring/context_mcp.py"; do
  if python3 -c "import py_compile,sys; py_compile.compile(sys.argv[1], cfile=sys.argv[2], doraise=True)" \
      "$f" "$PYCACHE/$(basename "$f").pyc" 2>/dev/null; then
    ok "py_compile $(basename "$f")"
  else
    bad "py_compile $(basename "$f")"
  fi
done

echo "== 3. MCP handshake (context_mcp.py)"
MCP_OUT="$(printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | timeout 25 python3 "$HERE/ring/context_mcp.py" 2>/dev/null)"
if printf '%s' "$MCP_OUT" | grep -q '"context_usage"' && printf '%s' "$MCP_OUT" | grep -q '"context_sessions"'; then
  ok "tools/list liefert context_usage + context_sessions"
else
  bad "MCP-Handshake ohne erwartete Tools"
fi
if printf '%s' "$MCP_OUT" | grep -q '"serverInfo"'; then ok "initialize beantwortet"; else bad "initialize ohne serverInfo"; fi

echo "== 4. Helper HTTP"
USAGE="$(curl -s -m 5 "$HELPER_URL/usage" || true)"
if printf '%s' "$USAGE" | grep -q '"missing_session"'; then
  ok "/usage antwortet (missing_session ohne Session-ID ist korrekt)"
elif printf '%s' "$USAGE" | grep -q '"used"'; then
  ok "/usage antwortet mit Messwerten"
elif [ -z "$USAGE" ]; then
  warn "Helper auf $HELPER_URL nicht erreichbar (App/Helper laeuft nicht - kein Fehler des Repos)"
else
  bad "/usage liefert Unerwartetes: $USAGE"
fi

echo "== 4b. MCP server (mcp/, official SDK)"
if [ -d "$HERE/mcp/node_modules" ]; then
  if command -v node >/dev/null && (cd "$HERE/mcp" && node test/smoke.mjs >/dev/null 2>&1); then
    ok "mcp/test/smoke.mjs: stdio-Handshake, tools/list, ein Call pro Tool"
  else
    bad "mcp/test/smoke.mjs fehlgeschlagen"
  fi
  if curl -fsS --max-time 3 http://127.0.0.1:8798/health >/dev/null 2>&1; then
    ok "HTTP-Transport antwortet auf 127.0.0.1:8798/health"
  else
    warn "HTTP-Dienst context-ring-mcp nicht erreichbar (systemctl --user start context-ring-mcp)"
  fi
else
  warn "mcp/node_modules fehlt - erst 'cd mcp && npm install'"
fi

echo "== 5. Repository hygiene"
if [ -f "$HERE/ring/limits.json" ] && python3 -c "import json,sys; json.load(open(sys.argv[1]))" "$HERE/ring/limits.json" 2>/dev/null; then
  ok "ring/limits.json ist gueltiges JSON"
else
  bad "ring/limits.json fehlt oder ist kaputt"
fi
if [ -d "$HERE/.git" ] && [ -n "$(cd "$HERE" && git status --porcelain 2>/dev/null | head -1)" ]; then
  warn "Arbeitsbaum nicht sauber (erwartet, wenn gerade umgebaut wird)"
else
  ok "Arbeitsbaum sauber"
fi

echo
if [ "$fail" -eq 0 ]; then
  echo "SMOKE: ok"
else
  echo "SMOKE: fehlgeschlagen"
fi
exit "$fail"
