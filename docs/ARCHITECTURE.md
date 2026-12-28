# Architecture

```
OpenWork window (patched index.html)
   └── ring/ring.js        draws the ring, polls a local endpoint, renders the panel
          │  HTTP GET 127.0.0.1:8799/usage, /context, POST /report
          ▼
   ring/ring_helper.py     reads <opencode>/opencode.db in mode=ro, answers JSON
          │  sqlite3, read-only
          ▼
   ~/.local/share/opencode/opencode.db
```

Nothing else is involved: no cloud call, no write access to the database, no socket
that leaves the loopback interface.

## Why a patched copy

OpenWork's UI is bundled and signed; there is no extension point for a status widget.
The engine already stores exact token counts per message, and OpenWork itself computes
the same numbers under *Settings → Developer → Advanced diagnostics → "Last request
context"*. The ring just surfaces them permanently.

`scripts/build-appimage.sh` therefore

1. extracts the AppImage into `work/squashfs-root/`,
2. rewrites `resources/app-update.yml` so the copy looks for updates in
   `svensons001/schroedinger` instead of the official feed,
3. copies `ring/ring.js` to `resources/app-dist/ring.js` and adds one `<script>` tag
   before `</body>` in `resources/app-dist/index.html` (the original is kept as
   `index.html.orig`),
4. cuts the runtime off the source image at its own `--appimage-offset` and appends a
   freshly packed squashfs, so the result is a normal AppImage again.

## The renderer patch (`ring/ring.js`)

* Finds the composer: the visible element containing a `textarea` or
  `[contenteditable="true"]` in the lower half of the window.
* Finds the model chip: `[aria-label="Change model"]`, or the chip inside the model
  popover. Only if that fails, it scores buttons by model name tokens (exact token
  matches weigh 10, substrings 1), restricted to the composer and a 140 px radius.
  Fallback: the last visible button in the composer.
* Clamps the ring position to the composer rectangle with a 4 px margin, so it can
  never end up outside the input field. Without a composer it hides instead of
  drawing at the window edge.
* Polls `/usage?session=<id>` every few seconds and `/context` when the panel opens.
* Colours: green below 80 %, amber 80–90 %, red above 90 % of the model limit.

## The helper (`ring/ring_helper.py`)

| Endpoint | Answer |
| --- | --- |
| `GET /usage?session=<id>` | `used`, `limit`, `pct`, `remaining`, `until_auto` |
| `GET /context?session=<id>` | full breakdown: last request, session totals, counts, `limit_source` |
| `POST /report` | writes a line to `ring.log` / `RING_LOG` (boot and diagnostic reports) |

* Context used = `input + cache.read + cache.write` of the latest assistant message.
* Session defaults to the most recent one when no id is given; without any session the
  answer is `{"error": "missing_session"}`, which is a healthy answer, not a failure.
* The database is opened with `file:...?mode=ro` and never written.

## Limit resolution

Order: app configuration (`providers.*.models.*.limit.context`) → `ring/limits.json`
exact model → family pattern → default. `ring/limits.json` values are deliberately
conservative: a smaller window makes the ring warn earlier rather than later. The
`limit_source` field in `/context` says which source won, so a guess is visible as a guess.

## Single instance

Electron keeps renderer and sidecar processes alive for a moment after the main window
closes. They keep the single-instance lock, and a fresh start then exits silently. When
restarting, stop the processes whose command line contains `/tmp/.mount_openwo` or
`openwork-linux-x86_64` before starting the patched copy.
