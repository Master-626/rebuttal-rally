# Verification Report — Rebuttal Rally · 歪理法庭

Verified on 2026-12-10 with Node.js `v24.22.3` and npm `11.21.1` on Linux.

## Command results

| Command | Result |
| --- | --- |
| `npm run lint` | Exit 0. ESLint reported no errors or warnings. |
| `npm run typecheck` | Exit 0. TypeScript reported no errors. |
| `npm test` | Exit 0. Vitest 3.2.7 passed all **46 tests across 6 files**. |
| `npm run build` | Exit 0. TypeScript passed and Vite 6.4.6 built 19 modules. |

## Test counts

| File | Passed | Coverage |
| --- | ---: | --- |
| `tests/byok-ui.test.ts` | 4 | Both languages show one set of labeled BYOK controls on Start. Both Forget key entry points clear the primary and judge keys, persist the unchecked setting, and store replacement keys only for the session. |
| `tests/card-renderer.test.ts` | 2 | Both formats grow highlight boxes with the number of rendered lines, keep radar labels clear of adjacent sections, and preserve enclosing quotes when truncating. |
| `tests/judge-schema.test.ts` | 10 | JSON extraction and repair, score normalization, winner calculation, highlight validation, and transcript sanitization. |
| `tests/match-engine.test.ts` | 6 | Round and phase progression, AI and friend turn flow, pass-device handoff, early-end rules, and character limits. |
| `tests/providers.test.ts` | 7 | Provider request builders, preview masking, and provider error handling. |
| `tests/storage-topics-i18n-card.test.ts` | 17 | Key storage and cleanup, topic screening, translation keys, card dimensions and radar geometry, wrapping at the exact width limit, CJK line breaks, grapheme clusters, quote stripping, and demo highlights. |

## Build and archive checks

- `dist/index.html` references `/rebuttal-rally/favicon.svg`. Vite copied the SVG into `dist` byte for byte.
- The ZIP passed an integrity check. Each archived file matches its source and sits under `rebuttal-rally/`. The archive excludes dependency, build, and Git directories, the root ZIP itself, and the removed brief. A case-insensitive term scan passed for project files, build output, and decompressed archive contents.
- BYOK interactions were tested in jsdom and Canvas layout was tested through recorded draw calls. `npm run preview -- --host 127.0.0.1 --port 4289 --strictPort` was blocked by the environment, so a live browser check of the rendered cards and favicon request was unavailable.
