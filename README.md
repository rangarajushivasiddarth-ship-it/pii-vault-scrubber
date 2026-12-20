# PII Vault Scrubber (v0.2.0)

Local-first Chrome MV3 extension that intercepts pastes into AI chats and masks secrets and PII with reversible placeholders (`[KEY_1]`, `[JWT_1]`, `[PHONE_1]`, etc.) kept strictly in browser session RAM.

- Zero outbound network requests during scrubbing
- Bare secret detection (no labels required) + forward/reversed labeled rules
- Saved Vault popup panel with masked previews, Reveal/Hide, ticket copy, delete, and Restore
- MIT licensed ? TypeScript, Vitest, and Manifest V3

## Install (Unpacked Chrome Extension)

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select `packages/extension`.
4. Refresh any already-open AI tab (`F5`).

## Reproduce Tests & Benchmark (< 60s)

```bash
cd packages/core
npm ci
npm run verify   # typecheck + unit tests + build + sync vendor/core
npm run bench    # deterministic 200-doc synthetic benchmark
```

Synthetic benchmark output (110 positive docs across 10 detector families + 90 negative lookalike docs; excludes local Aadhaar fixtures):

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

## Terms, Limits & Usage Conditions

- **License:** MIT License (Copyright 2026 Shiva Siddarth Rangaraju). See `LICENSE`.
- **No Warranty:** Provided "as is" without warranty of any kind. Treat this as a local safety net, not a guarantee against leaks ? review prompts before sending.
- **Covered:** Offline regex scrubbing on `paste` (`Ctrl+V`) for sites listed in `packages/extension/manifest.json` (`PRIVATE_KEY`, `DB_URL`, `JWT`, `TELEGRAM`, `KEY`, `SECRET`, `EMAIL`, `CARD`, `AADHAAR`, `PAN`, `PHONE`).
- **Not Covered:** Manual typing, file or image uploads, truncated private keys, unstructured names/addresses, and sites outside `manifest.json`. Heuristic rules (bare hex, mixed-case entropy) may occasionally mask unlabeled hashes or IDs.
- **Session Vault:** Mappings live only in `chrome.storage.session` RAM and clear when Chrome closes, when you click **Clear**, or when the extension reloads.
- **Issues & PRs:** Use synthetic/fake secrets only in issues, screenshots, and tests. Run `npm run verify` in `packages/core` before opening a PR.
