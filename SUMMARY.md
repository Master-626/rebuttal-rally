# Project Summary — Rebuttal Rally · 歪理法庭

## What Was Built

Built the complete, pure-static, bilingual (`简体中文` / `English`) party debate web game **Rebuttal Rally · 歪理法庭** using Vite and TypeScript (`base: '/rebuttal-rally/'`, MIT license, no backend).

### Key Modules & Files

- **Configuration & Types**:
  - [`package.json`](package.json), [`tsconfig.json`](tsconfig.json), [`vite.config.ts`](vite.config.ts), [`vitest.config.ts`](vitest.config.ts), [`eslint.config.js`](eslint.config.js)
  - [`src/types.ts`](src/types.ts) & [`src/config/providers.ts`](src/config/providers.ts) (centralized model defaults for OpenAI, Gemini API, DeepSeek, OpenRouter, and Custom OpenAI-compatible)
- **Topics, Prompts, & Judge Verification**:
  - [`src/topics/index.ts`](src/topics/index.ts): 12 lighthearted bilingual built-in topics (food, life, sci-fi) plus custom local topic builder and non-blocking safety keyword screen (`screenCustomTopic`)
  - [`src/prompts/index.ts`](src/prompts/index.ts): original debater persona and structured-JSON judge prompts with `<untrusted_transcript>` delimiting and angle-bracket sanitization
  - [`src/judge/schema.ts`](src/judge/schema.ts) & [`src/judge/orchestrator.ts`](src/judge/orchestrator.ts): raw/fenced/prose JSON extractor, 0–10 integer score clamping, local total recomputation, contradictory winner override, verbatim highlight substring verification, and 1-time automatic repair call
- **Match State Machine, Providers, Storage & Demos**:
  - [`src/match/engine.ts`](src/match/engine.ts): alternating turns, 2–5 rounds (default 3), opening/rebuttal/closing phases, `pass_device` interstitial in Friend 1v1 mode, early-end gating, per-language char limits (`280` zh / `500` en)
  - [`src/providers/client.ts`](src/providers/client.ts): direct-browser request builders, key-masked request preview builder, and `401/403`, `429`, timeout, and CORS/network error mapping
  - [`src/storage/index.ts`](src/storage/index.ts): `sessionStorage` default API key storage, opt-in `localStorage` persistence, one-click `forgetApiKeys()`, settings, and local match history
  - [`src/demo/index.ts`](src/demo/index.ts): 2 complete bilingual offline demos (Demo 1 vs AI on Tofu Pudding; Demo 2 Friend 1v1 on Aliens First Contact)
- **Canvas Verdict Card & Accessible UI**:
  - [`src/card/layout.ts`](src/card/layout.ts) & [`src/card/renderer.ts`](src/card/renderer.ts): locally rendered 《辩论裁决书》 / "Debate Verdict" Canvas card with code-drawn paper grain, 5-axis radar chart, custom "裁决 / VERDICT" stamp, grapheme-aware wrapping, and `1080×1350` / `1080×1080` PNG download & clipboard copy
  - [`src/i18n/index.ts`](src/i18n/index.ts), [`src/ui/dom.ts`](src/ui/dom.ts), [`src/ui/speech.ts`](src/ui/speech.ts), [`src/styles/main.css`](src/styles/main.css), [`src/main.ts`](src/main.ts): safe text-node DOM rendering (zero `innerHTML` for model output), First Request Preview modal, optional Web Speech API dictation, optional turn timer, responsive single-column mobile layout
- **CI, Docs, & Deliverable**:
  - [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (Node 22 & 24) and [`.github/workflows/pages.yml`](.github/workflows/pages.yml) (manual Pages deploy)
  - [`README.md`](README.md), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`LICENSE`](LICENSE), [`VERIFICATION.md`](VERIFICATION.md), and `rebuttal-rally.zip`

## Commands Run & Results

- `npm ci` — passed (191 packages)
- `npm run lint` (`eslint .`) — passed (0 errors, 0 warnings)
- `npm run typecheck` (`tsc --noEmit`) — passed (0 errors)
- `npm test` (`vitest run`) — passed (6 test files, 46 tests passed)
- `npm run build` (`tsc --noEmit && vite build`) — passed (`dist/` built with `/rebuttal-rally/` base path)
