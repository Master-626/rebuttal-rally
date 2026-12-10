# Contributing to Rebuttal Rally · 歪理法庭

Thank you for helping improve Rebuttal Rally! This is an AI-assisted, MIT-licensed open-source project under `Master-626/rebuttal-rally`.

## Local Development

Requires **Node.js 22+**.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173/rebuttal-rally/` in your browser.

## Required Verification Checks

Before opening a pull request, make sure all checks pass:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Topic Guidelines

- Built-in topics are defined in `src/topics/index.ts`.
- Keep topics strictly lighthearted (food, everyday life preferences, harmless sci-fi / what-if prompts).
- Provide natural `zh-Hans` and `en` titles plus `proLabel` and `conLabel`.
- Do **not** add topics involving politics, religion, historical disputes, regional/ethnic stereotypes, gender conflicts, real individuals, brand attacks, health/medical claims, or minors.

## Originality & Privacy Rules

- Keep all UI, prompts, artwork, and demo scripts 100% original and independent; do not imitate or reference commercial debate games.
- Do not add backend servers, telemetry/analytics, or external image dependencies.
- Never commit `.env` files, API keys, or personal identifying details.
