#!/usr/bin/env bash
# Startet die gepatchte OpenWork-Kopie und stellt vorher sicher, dass der
# MCP-Server context-ring in der Engine-Konfiguration eingetragen ist.
set -u
HERE="$(cd "$(dirname "$0")/.." && pwd)"
APP="${OPENWORK_APP:-$HOME/AppImages/schroedinger-ring/Schroedinger-Ring.AppImage}"

python3 "$HERE/ring/ensure_mcp.py" --quiet || true
# AppImages need /dev/fuse to mount. In containers or locked-down desktops,
# use the runtime's built-in extract-and-run mode instead.
if [[ ! -e /dev/fuse ]]; then
  export APPIMAGE_EXTRACT_AND_RUN=1
fi
exec "$APP" "$@"
