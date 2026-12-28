#!/usr/bin/env bash
# Build a patched OpenWork AppImage that loads ring.js.
#
# usage: build-appimage.sh /path/to/OpenWork-x.y.z-x86_64.AppImage [output.AppImage]
#
# Requirements: python3, squashfs-tools (mksquashfs).
set -euo pipefail

SRC="${1:-}"
OUT="${2:-}"

if [ -z "$SRC" ] || [ ! -f "$SRC" ]; then
  echo "usage: $0 /path/to/OpenWork-*.AppImage [output.AppImage]" >&2
  exit 1
fi
command -v mksquashfs >/dev/null || { echo "mksquashfs fehlt (Paket squashfs-tools)"; exit 1; }

HERE="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${WORKDIR:-$HERE/work}"
VERSION="$(basename "$SRC" .AppImage)"
[ -n "$OUT" ] || OUT="$(dirname "$SRC")/$(echo "$VERSION" | sed 's/^openwork/OpenWork-Ring/').AppImage"

echo "==> Quell-Image: $SRC"
echo "==> Arbeitsordner: $WORK"
rm -rf "$WORK"
mkdir -p "$WORK"

# 1. extract the AppImage
( cd "$WORK" && "$SRC" --appimage-extract >/dev/null )
ROOT="$WORK/squashfs-root"
[ -d "$ROOT" ] || { echo "Extraktion fehlgeschlagen"; exit 1; }

# 1b. point the updater at our own repository, so an official update cannot
#     silently replace this patched copy.
UPDATE_OWNER="${UPDATE_OWNER:-svensons001}"
UPDATE_REPO="${UPDATE_REPO:-schroedinger}"
UPD="$ROOT/resources/app-update.yml"
if [ -f "$UPD" ]; then
  cp "$UPD" "$UPD.orig"
  python3 - "$UPD" "$UPDATE_OWNER" "$UPDATE_REPO" <<'PYUPD'
import sys
path, owner, repo = sys.argv[1], sys.argv[2], sys.argv[3]
lines = open(path, encoding="utf-8").read().splitlines()
out, seen_owner, seen_repo = [], False, False
for line in lines:
    if line.startswith("owner:"):
        out.append(f"owner: {owner}"); seen_owner = True
    elif line.startswith("repo:"):
        out.append(f"repo: {repo}"); seen_repo = True
    else:
        out.append(line)
if not seen_owner:
    out.append(f"owner: {owner}")
if not seen_repo:
    out.append(f"repo: {repo}")
open(path, "w", encoding="utf-8").write("\n".join(out) + "\n")
PYUPD
  echo "==> Update-Kanal auf $UPDATE_OWNER/$UPDATE_REPO gesetzt"
else
  echo "==> app-update.yml nicht gefunden (kein Updater in diesem Image)"
fi

# 2. add ring.js and hook it into index.html
cp "$HERE/ring/ring.js" "$ROOT/resources/app-dist/ring.js"
IDX="$ROOT/resources/app-dist/index.html"
[ -f "$IDX.orig" ] || cp "$IDX" "$IDX.orig"
python3 - "$IDX" <<'PY'
import sys
path = sys.argv[1]
html = open(path, encoding="utf-8").read()
if "ring.js" in html:
    print("index.html war schon gepatcht")
else:
    needle = "</body>"
    if needle not in html:
        raise SystemExit("index.html: </body> nicht gefunden")
    html = html.replace(needle, '  <script src="./ring.js"></script>\n</body>', 1)
    open(path, "w", encoding="utf-8").write(html)
    print("index.html gepatcht")
PY

# 3. cut the runtime off the original image (offset reported by the runtime itself)
OFFSET="$("$SRC" --appimage-offset)"
echo "==> AppImage-Runtime: $OFFSET Bytes"
dd if="$SRC" of="$WORK/runtime.bin" bs=1 count="$OFFSET" status=none

# 4. repack the squashfs
echo "==> squashfs bauen"
mksquashfs "$ROOT" "$WORK/payload.squashfs" -noappend -comp zstd -b 131072 -no-progress >/dev/null

# 5. reassemble atomically
cat "$WORK/runtime.bin" "$WORK/payload.squashfs" > "$OUT.tmp"
chmod +x "$OUT.tmp"
mv -f "$OUT.tmp" "$OUT"
echo "==> Fertig: $OUT"
"$OUT" --appimage-offset >/dev/null && echo "==> Gegenprobe ok (Payload lesbar)"
