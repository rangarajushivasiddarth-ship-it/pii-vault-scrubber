import { performance } from "node:perf_hooks";
import { scrubText, TokenVault } from "../dist/index.js";

let a = 20261221;
const rng = () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (s) => s[Math.floor(rng() * s.length)];
const rand = (n, s) => Array.from({ length: n }, () => pick(s)).join("");
const LO = "abcdefghijklmnopqrstuvwxyz", UP = LO.toUpperCase(), DG = "0123456789";
const AN = LO + UP + DG, US = AN + "_-", HX = DG + "abcdef";
const ent = (v) => {
  const m = new Map();
  for (const c of v) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m.values()].reduce((s, n) => s - (n / v.length) * Math.log2(n / v.length), 0);
};
const bareKey = (n) => {
  for (;;) {
    const k = pick(LO) + pick(UP) + pick(DG) + pick(DG) + rand(n - 4, AN);
    if (ent(k) >= 3.95) return k;
  }
};
const hex = (n) => {
  for (;;) {
    const h = rand(n, HX);
    if (/[a-f]/.test(h) && /\d/.test(h) && new Set(h).size >= 12 && ent(h) >= 3.35) return h;
  }
};
const card = (sp) => {
  const p = "400000" + rand(9, DG);
  let s = 0, dbl = true;
  for (let i = p.length - 1; i >= 0; i -= 1) {
    let d = p.charCodeAt(i) - 48;
    if (dbl) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    s += d; dbl = !dbl;
  }
  const r = p + ((10 - (s % 10)) % 10);
  return sp ? r.replace(/(.{4})(?=.)/g, "$1 ") : r;
};
const vendor = (i) => [
  `AQ.${rand(32, US)}`, `sk-or-v1-${rand(32, HX)}`, `sb_secret_${rand(24, AN + "_")}`,
  `rzp_test_${rand(16, AN)}`, `whsec_${rand(28, AN)}`, `ghp_${rand(36, AN)}`,
][i % 6];
const pos = (cat, pre, sec, suf = "") => ({
  text: pre + sec + suf,
  expected: [{ category: cat, start: pre.length, end: pre.length + sec.length }],
});

const docs = [];
for (let i = 0; i < 10; i += 1) {
  const mob = `${6 + (i % 4)}${rand(9, DG)}`;
  docs.push(
    pos("PRIVATE_KEY", "Key:\n", `-----BEGIN PRIVATE KEY-----\nMIIE_FAKE_${rand(24, AN)}\n-----END PRIVATE KEY-----`, "\n"),
    pos("DB_URL", "DATABASE_URL=", `postgres://app_${i}:${rand(12, AN)}@db${i}.example.local:5432/app`, ";"),
    pos("JWT", i % 2 ? "token: " : "", `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ${rand(28, US)}.${rand(32, US)}`),
    pos("TELEGRAM", i % 2 ? "bot=" : "", `${100000000 + i * 111111}:AA${rand(33, US)}`),
    pos("KEY", i % 2 ? "Key " : "", i < 6 ? vendor(i) : bareKey(32)),
    pos("KEY", i % 2 ? "Val: " : "", hex(i % 2 ? 32 : 48)),
    i % 2 ? pos("SECRET", "", hex(40), " = CRON_SECRET") : pos("SECRET", "CRON_SECRET = ", hex(40)),
    pos("EMAIL", "Contact: ", `dev.user${i}@example${i}.test`, "."),
    pos("CARD", "Card: ", card(i % 2 === 0)),
    pos("PAN", i % 2 ? "PAN: " : "", rand(5, UP) + rand(4, DG) + pick(UP)),
    pos("PHONE", i % 2 ? "Call " : "", i % 2 ? `+91 ${mob.slice(0, 5)} ${mob.slice(5)}` : mob),
  );
  for (const text of [
    `git show commit ${hex(40)}`, `sha256: ${hex(64)}`,
    `const API_KEY = process.env.API_KEY_${i};`, `Authorization: Bearer your_access_token_here_${i}`,
    `password: required`, `const token = getAuthToken(req);`,
    `git@github.com:example-org/repo-${i}.git`,
    `const id = "550e8400-e29b-41d4-a716-4466554400${String(i).padStart(2, "0")}";`,
    `Order: 4242 4242 4242 4243 | Ref: 0000 0000 0000 0000 | Item: 1234567${String(i).padStart(3, "0")} | fn: getOAuth2AccessTokenHandler`,
  ]) docs.push({ text, expected: [] });
}

let tp = 0, fp = 0, fn = 0, fpDocs = 0;
const cats = new Map();
const t0 = performance.now();
for (const doc of docs) {
  const res = scrubText(doc.text, new TokenVault());
  const seen = new Set();
  let bad = false;
  for (const m of res.matches) {
    const k = doc.expected.findIndex((e, j) => !seen.has(j) && e.category === m.category && e.start === m.start && e.end === m.end);
    if (k !== -1) {
      seen.add(k); tp += 1;
      const c = cats.get(m.category) ?? { hit: 0, total: 0 }; c.hit += 1; cats.set(m.category, c);
    } else { fp += 1; bad = true; console.log(`FP: ${m.category} on ${JSON.stringify(doc.text.slice(0, 70))}`); }
  }
  doc.expected.forEach((e, j) => {
    const c = cats.get(e.category) ?? { hit: 0, total: 0 }; c.total += 1; cats.set(e.category, c);
    if (!seen.has(j)) { fn += 1; console.log(`FN: ${e.category} on ${JSON.stringify(doc.text.slice(0, 70))}`); }
  });
  if (!doc.expected.length && bad) fpDocs += 1;
}
const ms = performance.now() - t0, neg = docs.filter((d) => !d.expected.length).length;
const p = tp / (tp + fp || 1), r = tp / (tp + fn || 1), f1 = (2 * p * r) / (p + r || 1);
console.log(`\n=== PII Vault Scrubber Synthetic Benchmark (${docs.length} docs) ===`);
console.log(`TP/FP/FN: ${tp}/${fp}/${fn} | P: ${(p * 100).toFixed(2)}% | R: ${(r * 100).toFixed(2)}% | F1: ${(f1 * 100).toFixed(2)}%`);
console.log(`FP Docs: ${((fpDocs / neg) * 100).toFixed(2)}% (${fpDocs}/${neg}) | Time: ${ms.toFixed(2)} ms (${(ms / docs.length).toFixed(3)} ms/doc)`);
for (const [k, v] of [...cats.entries()].sort()) console.log(`  ${k.padEnd(12)} ${v.hit}/${v.total}`);