#!/usr/bin/env bash
# Add a menu entry (and helper autostart) for the patched build.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
APPIMAGE="$(ls -1 "$(dirname "$HERE")"/OpenWork-Ring-*.AppImage 2>/dev/null | head -1 || true)"
[ -n "$APPIMAGE" ] || { echo "Keine OpenWork-Ring-*.AppImage gefunden."; exit 1; }

mkdir -p "$HOME/.local/share/applications" "$HOME/.config/autostart"
DESK="$HOME/.local/share/applications/openwork-ring.desktop"
cat > "$DESK" <<DESKTOP
[Desktop Entry]
Type=Application
Name=OpenWork (Context Ring)
Comment=OpenWork copy with a context ring next to the model
Exec=$HERE/scripts/start.sh
Icon=$HERE/work/squashfs-root/openwork.png
Terminal=false
Categories=Development;
StartupWMClass=openwork
DESKTOP
chmod +x "$DESK"

cat > "$HOME/.config/autostart/openwork-ring-helper.desktop" <<AUTO
[Desktop Entry]
Type=Application
Name=OpenWork Context Helper
Exec=/bin/bash -c 'pgrep -f "[r]ing_helper\\.py" >/dev/null || (cd $HERE && setsid nohup python3 ring_helper.py >>helper.log 2>&1 < /dev/null &)'
Terminal=false
NoDisplay=true
X-GNOME-Autostart-enabled=true
AUTO
echo "Menueeintrag: $DESK"
echo "Autostart:    $HOME/.config/autostart/openwork-ring-helper.desktop"
