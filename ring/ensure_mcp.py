#!/usr/bin/env python3
"""Stellt sicher, dass der context-ring-MCP-Server in der Engine-Konfiguration steht.

Die OpenWork-App schreibt ihre eigene Konfiguration beim Start neu und entfernt
dabei fremde MCP-Eintraege. Dieses Skript traegt den Eintrag idempotent in beide
Config-Dateien ein, die die Engine liest, und laesst vorhandene Eintraege stehen.

Aufruf: python3 ring/ensure_mcp.py [--quiet]
"""
from __future__ import annotations

import json
import os
import pathlib
import shutil
import sys
import time

HOME = pathlib.Path.home()
SERVER = HOME / "OpenWork_Context_Ring" / "ring" / "context_mcp.py"
PYTHON = "/usr/bin/python3"

CONFIGS = [
    HOME / ".config/opencode/opencode.json",
    HOME / ".config/openwork/opencode-v2/state/config/opencode.json",
    HOME / ".config/openwork/runtime-opencode-config.json",
]

ENTRY = {
    "type": "local",
    "command": [PYTHON, str(SERVER)],
    "enabled": True,
}


def ensure(path: pathlib.Path) -> str:
    if not path.exists():
        return "fehlt"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as error:  # noqa: BLE001
        return f"unlesbar ({error})"
    mcp = data.setdefault("mcp", {})
    if mcp.get("context-ring") == ENTRY:
        return "unveraendert"
    backup = path.with_suffix(path.suffix + ".bak-mcp-" + time.strftime("%Y%m%d%H%M%S"))
    shutil.copy2(path, backup)
    mcp["context-ring"] = ENTRY
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return "eingetragen"


def main() -> int:
    quiet = "--quiet" in sys.argv
    if not SERVER.exists():
        print(f"context_mcp.py fehlt: {SERVER}", file=sys.stderr)
        return 1
    for path in CONFIGS:
        result = ensure(path)
        if not quiet:
            print(f"  {path.relative_to(HOME)}: {result}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
