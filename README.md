# OpenWork Context Ring

A small context meter for the [OpenWork](https://openworklabs.com/) desktop app on Linux.
A ring next to the model chip shows how much of the model's context window is in use;
a click opens the full breakdown (fresh input, cache reads, output, cost, compactions).

```
   [composer]                         ollama-cloud / deepseek-v4.1-flash
                                      fresh input            5.9k
   DeepSeek V4.1 Flash  ◕ 51%         cache read           502.8k
                                      output                  201
                                      ─────────────────────────────
                                      509k / 1M              50.9 %
```

It works by patching a **copy** of the official OpenWork AppImage. The installed app stays
untouched, and nothing leaves the machine: the helper only reads OpenWork's local engine
database, read-only.

## Install

Requirements: Linux x86_64, `python3`, `node` (only for `tests/smoke.sh`),
`squashfs-tools` (`mksquashfs`) and an OpenWork AppImage.

```bash
# 1. build a patched copy (writes OpenWork-Ring-<version>.AppImage next to the source)
./scripts/build-appimage.sh ~/AppImages/OpenWork-x.y.z-x86_64.AppImage

# 2. start helper + patched app
./scripts/start.sh ~/AppImages/OpenWork-Ring-x.y.z-x86_64.AppImage

# 3. optional: menu entry and helper autostart
./scripts/install-desktop.sh
```

Close the unpatched OpenWork before starting the patched copy — only one instance can run.

## Layout

| Path | What |
| --- | --- |
| `ring/ring.js` | renderer patch: draws the ring and the panel |
| `ring/ring_helper.py` | local HTTP helper on `127.0.0.1:8799`, reads the engine DB read-only |
| `ring/context_mcp.py` | the same numbers as a stdio MCP server |
| `ring/limits.json` | context windows when the app config does not state one |
| `scripts/` | build, start, helper start, desktop entry |
| `docs/ARCHITECTURE.md` | how the patch, the helper and the database fit together |
| `docs/MCP.md` | MCP tools and registration in OpenWork |
| `docs/COMPACTION.md` | measured compaction behaviour and the calibration gap |
| `tests/smoke.sh` | syntax checks, MCP handshake, helper health |

## Requirements and limits

* **Updates break it.** The copy stays on the patched version; rebuild after an OpenWork
  update. The patched copy checks `svensons001/schroedinger` for updates, not the official feed.
* **Logs** go to `work/` (`work/ring.log`, `work/helper.log`), the extraction to `work/squashfs-root/`.
* No network access beyond `127.0.0.1`, no telemetry.

## Tests

```bash
./tests/smoke.sh
```

## Uninstall

Delete `work/`, the patched AppImage, `~/.local/share/applications/openwork-ring.desktop`
and `~/.config/autostart/openwork-ring-helper.desktop`.

## License

MIT, © 2026 Sven Hotzkow. See [LICENSE](LICENSE).

## Starting the patched copy

Start it through the wrapper, not the AppImage directly:

```bash
scripts/start-ring.sh
```

The wrapper runs `ring/ensure_mcp.py` first, which keeps the `context-ring` MCP entry in the
engine configuration. The app rewrites parts of that configuration on start, so an entry added
by hand disappears again; the wrapper re-adds it every time. The desktop entry points at the
wrapper for the same reason.
