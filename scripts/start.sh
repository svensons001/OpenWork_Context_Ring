#!/usr/bin/env bash
# Start the helper (if needed) and the patched AppImage.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
APPIMAGE="${1:-$(ls -1 "$(dirname "$HERE")"/OpenWork-Ring-*.AppImage 2>/dev/null | head -1 || true)}"

if ! pgrep -f "[r]ing_helper\.py" >/dev/null 2>&1; then
  setsid nohup python3 "$HERE/ring_helper.py" >>"$HERE/helper.log" 2>&1 < /dev/null &
  sleep 0.6
fi

if [ -z "${APPIMAGE:-}" ] || [ ! -f "$APPIMAGE" ]; then
  echo "Patched AppImage nicht gefunden - erst scripts/build-appimage.sh ausfuehren." >&2
  exit 1
fi
exec "$APPIMAGE" --force-dark-mode "$@"
