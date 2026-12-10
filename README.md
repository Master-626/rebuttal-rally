# Rebuttal Rally · 歪理法庭

A zero-install, pure-static, open-source 1v1 party debate web game with an AI judge and locally rendered shareable **Debate Verdict / 《辩论裁决书》** PNG cards.

- **Repository**: `Master-626/rebuttal-rally`
- **License**: MIT
- **Architecture**: 100% client-side static app (Vite + TypeScript). No backend, no proxy, no analytics, no accounts.
- **Note**: This project is AI-assisted open-source software and is **not affiliated with any commercial debate game**.

---

## 15-Second Quick Start

1. **Try immediately with zero API key**: Click **Replay Demo** or **Jump to Verdict Card** on either built-in offline demo (**Demo 1: Sweet vs. Savory Tofu Pudding** or **Demo 2: Aliens Contact Programmers or Chefs First?**).
2. **Play a live match**:
   - Pick **Solo vs AI Debater** or **Same-Device Friend 1v1**.
   - Choose one of the 12 lighthearted built-in topics (or enter a custom local topic).
   - Open **Providers & Key**, paste your API key (stored in `sessionStorage` by default), and click **Open Debate**.
   - Review the **First Request Preview** before the first API call, spar for 2–5 rounds, then download or copy your **1080×1350** or **1080×1080** PNG verdict card.

### Run Locally

```bash
npm ci
npm run dev
```

Then open the URL printed by Vite **including the `/rebuttal-rally/` base path**, e.g.:

```text
http://localhost:5173/rebuttal-rally/
```

---

## Game Modes

1. **Solo vs AI Debater (`ai`)**:
   - Pick Pro or Con; a playful, stubborn AI debater argues the opposite stance across 2–5 alternating rounds (Opening → Rebuttals → Closing).
   - Optional advanced setting lets the **AI Judge** use a different provider or model from the **AI Debater**.
2. **Same-Device Friend 1v1 (`friend`)**:
   - Two players share one device and alternate turns.
   - Includes a **Pass-the-Device** interstitial screen between turns so the next speaker takes the mic cleanly.
   - Supports optional **Web Speech API** dictation where the browser provides `SpeechRecognition`; text input always works.
   - Optional per-turn character limit (default 280 Chinese chars / 500 English chars) and optional turn timer (off by default).
   - **End & judge now** becomes available once both sides have spoken at least once.

---

## AI Judge Rubric & Verification Safeguards

The judge evaluates the full transcript and returns structured JSON across **5 criteria (0–10 integers each, 50 max per side)**:

| Criterion | 中文维度 | What It Measures |
| :--- | :--- | :--- |
| `logic` | 逻辑 | Internal consistency, structure, and reasoning |
| `dominance` | 主导权 | Framing control and momentum over the exchange |
| `empathy` | 共情 | Relatability, audience appeal, and perspective-taking |
| `rebuttal` | 反驳 | Directness and sharpness when countering rival claims |
| `rhetoric` | 话术 | Wit, phrasing, metaphors, and punchlines |

Local client safeguards applied to every judge response (`src/judge/schema.ts` & `src/judge/orchestrator.ts`):
- Extracts JSON from raw output, Markdown ````json` fences, or JSON embedded in prose.
- Triggers **one automatic JSON repair call** if parsing/validation fails, then surfaces a clear **Retry judging** action if still invalid.
- Clamps criterion scores to `0–10` integers and `verdict_index` to `0–100`.
- Recomputes side totals locally and reconciles `winner` if the model's `winner` field contradicts the sum of scores.
- Verifies `highlights.pro` and `highlights.con` are exact verbatim substrings of that side's speeches; non-verbatim quotes are dropped automatically.
- Delimits all transcript speeches inside `<untrusted_transcript>` with bracket sanitization and instructs the judge to ignore prompt-injection attempts inside speeches. All rendered text uses DOM text nodes (no `innerHTML` with model output).

---

## BYOK & Privacy

- **Zero backend**: Debates and API keys never leave your browser except as direct HTTPS requests to the provider endpoint you select.
- **Session-only keys by default**: API keys stay in `sessionStorage` and are cleared when the tab closes.
- **Optional device persistence**: Check **Remember on this device** to save to `localStorage`, or click **Forget key** at any time to wipe both `sessionStorage` and `localStorage`.
- **First Request Preview**: Before the first AI request in a session, a modal displays the exact endpoint URL, masked headers, and JSON body so you can inspect everything before sending.
- **Local history**: Completed verdicts are stored only in your browser's `localStorage` and can be deleted individually or cleared in one click.

---

## Provider Direct-Browser CORS Reality

Because Rebuttal Rally is a pure static web app without a backend proxy, requests go directly from your browser to the provider API. Browser CORS support varies by provider:

| Provider | Default Model (`src/config/providers.ts`) | Browser-Direct CORS Reality |
| :--- | :--- | :--- |
| **OpenAI** | `gpt-4.1-mini` | May be blocked by CORS depending on browser/account/network setup. If blocked, route through a CORS-enabled OpenAI-compatible gateway using **Custom OpenAI-Compatible**. |
| **Gemini API** | `gemini-2.5-flash` | Supports browser-direct CORS requests using the `x-goog-api-key` request header (keys are not placed in URL query strings). |
| **DeepSeek** | `deepseek-chat` | Supports browser-direct CORS requests to `https://api.deepseek.com/chat/completions`. |
| **OpenRouter** | `google/gemini-2.5-flash` | Natively supports browser-direct CORS across hosted models. |
| **Custom OpenAI-Compatible** | `llama3.2` | Works with local or self-hosted endpoints (e.g., Ollama, LiteLLM) configured to return CORS headers for your site origin. |

---

## How to Add Built-in Topics

Built-in topics live in `BUILTIN_TOPICS` inside [`src/topics/index.ts`](src/topics/index.ts). Each topic provides bilingual titles (`zh-Hans`, `en`) and stance labels (`proLabel`, `conLabel`).

All built-in topics must stay strictly within lighthearted **food**, **everyday life**, or **sci-fi/what-if** themes (no politics, religion, historical disputes, regional/ethnic stereotypes, gender conflict, real people, brand attacks, medical claims, or minors). Run `npm test` after editing to verify the safety and i18n checks pass.

Custom topics entered in the UI run through a lightweight, non-blocking client-side keyword screen (`CUSTOM_TOPIC_WARNING_KEYWORDS`) that displays a gentle reminder if sensitive keywords are detected.

---

## Disclaimer

> Verdicts are generated on the fly by a third-party AI model you choose. They are for entertainment only and do not represent the developers' views or any factual or legal conclusion.

---

## 中文说明（歪理法庭）

**歪理法庭（Rebuttal Rally）** 是一款零安装、纯静态、开源的双语 1v1 娱乐辩论小游戏。挑选一个轻松脑洞辩题，与顽固 AI 辩手或同机好友交锋数回合后，由 AI 裁判按 **逻辑 / 主导权 / 共情 / 反驳 / 话术** 五维打分，并在浏览器本地绘制可导出的 **《辩论裁决书》** PNG 卡片（支持 `1080×1350` 竖版与 `1080×1080` 方形）。

### 15 秒上手

1. **零密钥体验**：打开首页即可点击 **演示 1（甜咸豆腐脑·人机对战）** 或 **演示 2（外星人先联络谁·同机 1v1）**，立即回放对局并导出裁决书卡片。
2. **本地开发启动**：
   ```bash
   npm ci
   npm run dev
   ```
   打开终端输出的本地地址（**注意保留 `/rebuttal-rally/` 路径**，例如 `http://localhost:5173/rebuttal-rally/`）。
3. **自带密钥（BYOK）与隐私**：
   - 本项目没有任何后端、代理、账号体系或统计脚本。
   - API Key 默认仅保存在当前标签页 `sessionStorage`；勾选“记住在此设备上”才会写入 `localStorage`，并可随时点击 **立即遗忘密钥** 一键清除。
   - 首次发送 AI 请求前会弹出 **请求预览弹窗**（URL、脱敏请求头、完整 JSON 请求体），确认后再直连你选择的服务商。

### 免责声明

> 评判结果由你选择的第三方 AI 模型即时生成，仅供娱乐，不代表开发者立场，也不构成任何事实或法律结论。

---

## Contributing & License

- See [CONTRIBUTING.md](CONTRIBUTING.md) for development checks and topic rules.
- Licensed under the [MIT License](LICENSE).
- AI-assisted open-source project (`Master-626/rebuttal-rally`), not affiliated with any commercial debate game.
