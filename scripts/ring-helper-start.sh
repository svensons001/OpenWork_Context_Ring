#!/usr/bin/env bash
# Start the context helper exactly once, detached.
#
# Used by scripts/start.sh, the desktop autostart entry and by hand.
# Logs go to work/ (git-ignored), so the repository root stays clean.
set -u
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO/ring" || exit 0

if pgrep -f "[r]ing_helper\.py" >/dev/null 2>&1; then
  exit 0
fi

mkdir -p "$REPO/work"
RING_LOG="$REPO/work/ring.log" \
  setsid nohup python3 ring_helper.py >>"$REPO/work/helper.log" 2>&1 < /dev/null &
