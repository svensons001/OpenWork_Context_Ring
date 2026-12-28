# Compaction

OpenWork's engine summarises the conversation ("compaction") when the context window fills
up. It is not configurable in OpenWork 0.18.x, and its threshold does not match the ring's
`auto_at` assumption, so the two numbers drift apart on small local models.

## What the ring assumes

The ring assumes compaction at **84 %** of the model limit and shows
`until_auto = auto_at − used`, because that is what the engine did on large windows
(compactions at 838k and 835k of a 1M window).

| Load | Ring | Message |
| --- | --- | --- |
| below 80 % | green | plenty of room |
| 80–90 % | amber | compaction approaching |
| above 90 % | red | compact now |

## What was measured

Test run on 2026-12-28 with a small local model, filled with ~20 000 characters per round:

| Point | Helper `/context` | Engine |
| --- | --- | --- |
| before compaction | 17 093 used, 13.0 %, `counts.compaction: 1` | — |
| after compaction | 12 231 used, 9.3 %, `counts.compaction: 2` | 2 × `compaction`, `reason: "auto"`, `status: "completed"` |

Model: `mistral:7b`, real window 32 768 tokens. The engine compacted at roughly
**17 000 tokens ≈ 47–52 % of the real window**, while the helper displayed **13 %** —
because it resolved the limit to 131 072 (family pattern `mistral`) instead of the exact
`mistral:7b` entry in `limits.json`. On this model the app configuration wins over the
exact table entry, so the ring warns far too late.

## Consequence: calibration is needed

The 84 % assumption holds for large cloud windows but not for small local models whose
configured limit disagrees with the real one. Two separate things have to be fixed:

1. **Limit resolution.** A wrong limit makes every percentage wrong. `limit_source` in
   `/context` shows which source won; when a model's real window is smaller than the
   resolved one, add or correct the exact entry in `ring/limits.json` and make sure the app
   configuration is not overriding it.
2. **Threshold.** With correct limits, the engine's threshold still needs measuring per
   model family. Until then the ring's `auto_at` is an estimate; the honest display is
   `used / limit` plus `limit_source`, which is always shown.

`/compact` is not available through the engine CLI — the slash command is treated as a
normal prompt there. Use the app's command palette ("compact") when the ring turns red.

## Measured threshold (28.12.2026)

Seven real compactions in one session (`deepseek-v4.1-flash`, 1,000,000 token window).
Token count used immediately before each compaction:

| # | Used tokens | Share of window |
| --- | --- | --- |
| 1 | 850,459 | 85.0 % |
| 2 | 847,316 | 84.7 % |
| 3 | 848,134 | 84.8 % |
| 4 | 881,856 | 88.2 % |
| 5 | 884,074 | 88.4 % |
| 6 | 891,153 | 89.1 % |
| 7 | 890,916 | 89.1 % |

Average **86.6 %**, so the helper uses `compactionRatio: 0.85` from `limits.json` — it warns
slightly earlier than the engine acts, which is the useful direction.

Edge case: a *single* very large message compacts immediately, regardless of the ratio
(observed with a 40,000 character first message against a 32,768 token model).
