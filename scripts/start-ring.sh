#!/usr/bin/env bash
# Startet die gepatchte OpenWork-Kopie und stellt vorher sicher, dass der
# MCP-Server context-ring in der Engine-Konfiguration eingetragen ist.
set -u
HERE="$(cd "$(dirname "$0")/.." && pwd)"
APP="${OPENWORK_APP:-$HOME/AppImages/schroedinger-ring/OpenWork-Ring-0.18.83.AppImage}"

python3 "$HERE/ring/ensure_mcp.py" --quiet || true
exec "$APP" "$@"
