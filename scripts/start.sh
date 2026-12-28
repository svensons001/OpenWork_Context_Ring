#!/usr/bin/env bash
# Start the helper (if needed) and the patched AppImage.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"

if [ -n "${1:-}" ]; then
  APPIMAGE="$1"
else
  APPIMAGE="$(ls -1 "$(dirname "$HERE")"/OpenWork-Ring-*.AppImage 2>/dev/null | head -1 || true)"
  [ -n "$APPIMAGE" ] || APPIMAGE="$(ls -1 "$HOME"/AppImages/*/OpenWork-Ring-*.AppImage 2>/dev/null | head -1 || true)"
fi

"$HERE/scripts/ring-helper-start.sh"

if [ -z "${APPIMAGE:-}" ] || [ ! -f "$APPIMAGE" ]; then
  echo "Patched AppImage nicht gefunden - erst scripts/build-appimage.sh ausfuehren." >&2
  exit 1
fi
exec "$APPIMAGE" --force-dark-mode "$@"
