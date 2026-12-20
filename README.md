# PII Vault Scrubber

**You know that half second right after you hit `Ctrl+V` into an AI chat with important APIs, env snippets, or a code chunk, freeze, and whisper "wait, was that my actual prod key?"**

Yeah. I built this because of that exact moment.So tht the oops! moment is saved from risk!

PII Vault Scrubber is a local Chrome MV3 extension that grabs your paste before it lands in the chat box and swaps secrets and PII for reversible placeholders (`[KEY_1]`, `[JWT_1]`, `[DB_URL_1]`, `[PHONE_1]`). Everything stays inside browser session RAM. Zero servers. Zero outbound network requests while scrubbing. Sending my leaked keys to a third party server just to hide them felt like a really dumb joke.

`v0.2.0` | `MIT License` | `TypeScript` | `Vitest` | `Manifest V3`

## How it works

1. You hit `Ctrl+V` on a supported AI site listed in `packages/extension/manifest.json`.
2. The local engine scans the clipboard text right inside the browser using regex, checksum, and entropy rules across 11 categories.
3. Matched values get saved only in `chrome.storage.session` RAM and replaced with clean tokens like `[KEY_1]` or `[PHONE_1]` before the prompt ever hits the page.
4. Open the Saved Vault popup anytime to see masked previews, toggle Reveal or Hide, copy tickets, delete single items, clear everything, or restore text locally.

## Why this matters (the scary 2025 and 2026 numbers)

People love acting like secret leaks only happen to sleepy interns. Recent reports say otherwise.

### People are definitely pasting secrets into AI
* **5,903 leaked credentials in AI prompts:** Harmonic Security analyzed over 22.4 million enterprise GenAI prompts in 2025 and caught 5,903 credentials pasted right inside chats. In their monitored sample, 71.2% of total sensitive exposures hit ChatGPT, and 16.9% went through personal free tier accounts.
* **22% of pastes carry sensitive data:** LayerX's October 2025 browser report found 77% of AI users paste into AI tools, and 22% of those pastes contained PII or card data.
* **Over 10,000 pastes a day:** Menlo Security's 2025 report logged 313,120 paste actions into GenAI tools in a single month inside their monitored subset alone.
* **India snapshot:** Netskope Threat Labs' July 2026 India report found monitored organizations averaging over 3,000 AI data policy violations a month (49% source code, 23% regulated data, 23% IP, and 5% passwords and API keys).

### Keys spread faster than most devs realize
* **28.65 million new hardcoded secrets:** GitGuardian's State of Secrets Sprawl 2026 counted 28.65M new secrets pushed to public GitHub in 2025 (up 34% year over year). AI service keys alone jumped 81% to roughly 1.28M.
* **AI coding speeds up mistakes too:** Commits coauthored by Claude Code leaked secrets at a 3.2% rate versus 1.5% across public commits overall (fair caveat: humans still hit push).
* **MCP configs are next:** GitGuardian also found 24,008 unique secrets in public MCP configuration files, with 2,117 still valid.
* **47 seconds to discovery:** Truffle Security planted a public test key and watched automated scanners spot it in 47 seconds, with abuse starting in 4 minutes. Barely enough time to grab water from the kitchen.

### Real bills that ruin your whole week

| Who / Source | What happened | Damage |
|---|---|---|
| 3 person startup in Mexico (*The Register*, Mar 2026) | One leaked Gemini key abused for 48 hours (normal bill was ~$180/month) | **$82,314.44** |
| Student on `r/googlecloud` (Sep 2025) | Started with a $300 student credit, Gemini key leaked on GitHub | **$55,444.78** |
| Developer on `r/googlecloud` (May 2026) | Exposed Google `AIza...` key linked to Truffle Security's Feb 2026 Gemini scope bug | **$10,138** |
| DoiT GCP Incident Report (Sep 2026) | 77% of their GCP incidents in 6 months came from leaked or unrestricted API keys | **$200,000+** in hours |
| Google Threat Intelligence (cited Dec 2026) | Stolen key resellers blasting past 1,000 requests/sec | **~$1,000,000** in one case |

A local paste firewall does not replace hard spend caps, scoped keys, or Git push protection. It stops the accidental `Ctrl+V` before the raw key ever leaves your browser.

## What is inside (`v0.2.0`)

* **11 detector categories across engine and popup chips:** `PRIVATE_KEY`, `DB_URL`, `JWT`, `TELEGRAM`, `KEY`, `SECRET`, `EMAIL`, `CARD`, `AADHAAR`, `PAN`, and `PHONE`.
* **Bare secret detection (no labels needed):** Spots naked JWTs, Telegram bot tokens, Gemini `AQ.` keys, OpenRouter keys, Supabase `sb_secret_` keys, Razorpay `rzp_` keys, Stripe `whsec_` keys, high entropy mixed tokens, and bare hex strings.
* **Forward and reversed labeled rules:** Catches `CRON_SECRET = <val>` and `<val> = CRON_SECRET`, because we all write chaotic `.env` notes at 2 AM.
* **Saved Vault popup:** Masked previews, Reveal/Hide, ticket copy, single item delete, Clear, and Restore.
* **Smart noise skips:** UUID span guard stops numeric chunks inside 36 character UUIDs from falsely tripping `CARD`, `AADHAAR`, or `PHONE`. Also ignores `commit` SHAs, `sha256:` digests, `process.env.*` references, placeholder bearer tokens, and `git@` SSH remotes.
* **Automated sync:** Running `npm run verify` runs typecheck, unit tests, build, and copies the fresh bundle into `packages/extension/vendor/core/`.

## Install (Unpacked Chrome Extension)

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select `packages/extension`.
4. Refresh any already open AI tab (`F5`) so the content script wakes up.

## Reproduce Tests & Benchmark (under 60s)

```bash
cd packages/core
npm ci
npm run verify   # typecheck + unit tests + build + sync vendor/core
npm run bench    # deterministic 200-doc synthetic benchmark
```

Latest synthetic benchmark output (110 positive docs across 10 detector families plus 90 negative lookalike docs; excludes local Aadhaar fixtures):

```text
=== PII Vault Scrubber Synthetic Benchmark (200 docs) ===
TP/FP/FN: 110/0/0 | P: 100.00% | R: 100.00% | F1: 100.00%
FP Docs: 0.00% (0/90) | Time: 11.81 ms (0.059 ms/doc)
  CARD         10/10
  DB_URL       10/10
  EMAIL        10/10
  JWT          10/10
  KEY          20/20
  PAN          10/10
  PHONE        10/10
  PRIVATE_KEY  10/10
  SECRET       10/10
  TELEGRAM     10/10
```

Unit tests (`npm run verify`): **3 test files / 9 tests passed**, `tsc --noEmit` clean.

Quick honesty check: those `100.00%` scores come from a synthetic test suite, not chaotic real world prod logs at 3 AM. Regex is fast, not magic.

## Roadmap (`v0.3`)

* Move extra chat domains into `optional_host_permissions` so users opt in per site
* Local Node proxy option for CLI workflows alongside browser paste protection
* Optional local WebGPU or ONNX NER pass for unstructured names and addresses
* Custom extension icons and broader typing or file check experiments

## Terms, Limits & Usage Conditions

* **License:** MIT License (Copyright 2026 Shiva Siddarth Rangaraju). See `LICENSE`.
* **No Warranty:** Provided "as is" without warranty of any kind. Treat this as a local safety net, not a guarantee against leaks. Always review prompts before sending.
* **Covered:** Offline regex scrubbing on `paste` (`Ctrl+V`) for sites listed in `packages/extension/manifest.json` (`PRIVATE_KEY`, `DB_URL`, `JWT`, `TELEGRAM`, `KEY`, `SECRET`, `EMAIL`, `CARD`, `AADHAAR`, `PAN`, `PHONE`).
* **Not Covered:** Manual typing, file or image uploads, cut off private keys, unstructured names or addresses, and sites outside `manifest.json`. Heuristic rules (bare hex, mixed case entropy) may occasionally mask unlabeled hashes or IDs.
* **Cloud Hygiene Still Matters:** Keep hard spend caps, scoped keys, key rotation, and Git push protection turned on.
* **Session Vault:** Mappings live only in `chrome.storage.session` RAM and clear when Chrome closes, when you click **Clear**, or when the extension reloads.
* **Issues & PRs:** Use synthetic or fake secrets only in issues, screenshots, and tests. Run `npm run verify` in `packages/core` before opening a PR.
