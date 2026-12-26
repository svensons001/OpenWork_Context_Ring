# OpenWork Context Ring

A small context meter for the [OpenWork](https://openwork.ai) desktop app on Linux:
a ring next to the model chip shows how much of the model's context window is used,
and a click opens the full context breakdown.

```
   [composer]                         ollama-cloud / deepseek-v4.1-flash
                                      Eingabe (neu)            5.9k
   DeepSeek V4.1 Flash  ◕ 51%         Cache gelesen        502.8k
                                      Antwort                 201
                                      ─────────────────────────────
                                      509k / 1Mio            50.9 %
```

It works by patching a **copy** of the official OpenWork AppImage. Your installed app
stays untouched, and nothing is sent anywhere: the helper only reads OpenWork's local
engine database.

## Why a patched copy

OpenWork's UI is bundled and signed; there is no extension point for a status widget.
The engine already stores exact token counts per message, and OpenWork itself computes
the same numbers in *Settings → Developer → Advanced diagnostics → "Last request context"*.
The ring just surfaces them permanently.

## How it works

```
OpenWork window (patched index.html)
   └── ring.js        draws the ring, polls a local endpoint, renders the panel
          │  HTTP 127.0.0.1:8799
          ▼
   ring_helper.py     reads <opencode>/opencode.db read-only and answers /usage, /context
```

* `ring.js` is loaded by the patched renderer. It finds the model chip in the composer,
  places an 18 px ring to its right and colours it green → amber → red.
* `ring_helper.py` reads the OpenCode engine database (`~/.local/share/opencode/opencode.db`)
  in `mode=ro` and never writes to it.
* Context used = `input + cache.read + cache.write` of the latest assistant message,
  divided by the model's context window.

## Install

Requirements: Linux x86_64, `python3`, `squashfs-tools` (`mksquashfs`), and an OpenWork
AppImage.

```bash
# 1. build a patched copy (writes OpenWork-Ring-<version>.AppImage next to the source)
./scripts/build-appimage.sh ~/Downloads/OpenWork-x.y.z-x86_64.AppImage

# 2. start the helper once and keep it running (or use scripts/autostart)
python3 ring_helper.py &

# 3. close OpenWork, then start the patched copy
./OpenWork-Ring-x.y.z-x86_64.AppImage
```

`scripts/start.sh` starts the helper if needed and then launches the patched AppImage.
`scripts/install-desktop.sh` adds a menu entry and an autostart item for the helper.

## The panel

Clicking the ring opens:

* usage bar with `used / limit` and percent
* last request: fresh input, cache read, cache written, output, reasoning
* session totals: input, cache read, output, cost
* history: user messages, assistant answers, compactions

Close with a click outside or `Esc`.

## Configuration

| Setting | Where | Default |
| --- | --- | --- |
| helper port | `RING_PORT` in `ring_helper.py`, `HELPER` in `ring.js` | `8799` |
| database path | `OPENWORK_DB` | `~/.local/share/opencode/opencode.db` |
| context limits | `LIMITS` in `ring_helper.py` | `1_000_000` for known models, else `DEFAULT_LIMIT` |
| panel language | strings in `ring.js` | German |

## Caveats

* **Updates break it.** The copy stays on the version you patched; rebuild after an
  OpenWork update (`scripts/build-appimage.sh` again, one minute).
* **One instance only.** Close the unpatched app before starting the patched copy.
* The patch is `index.html` plus one file (`ring.js`). The original `index.html` is
  kept as `index.html.orig` inside the extracted tree.
* Model context windows are not all equal: adjust `LIMITS` if your provider differs.
* No network access beyond `127.0.0.1`. No telemetry.

## Uninstall

Delete the extracted work directory and the patched AppImage, plus
`~/.local/share/applications/openwork-ring.desktop` and the matching autostart file.

## License

MIT, © 2026 Sven Hotzkow. See [LICENSE](LICENSE).
