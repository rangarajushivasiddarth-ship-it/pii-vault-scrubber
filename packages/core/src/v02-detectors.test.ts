import { describe, expect, it } from "vitest";
import { scrubText } from "./scrubber.js";
import { TokenVault } from "./vault.js";

describe("v0.2 bare and extended detectors", () => {
  const fakeHex48 = "a7f39c12e4b805d62f1a8c3e7b904d25c6e1a3f8b04d729c";
  const fakeSha40 = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b";

  it("masks bare secrets and PII with zero labels", () => {
    const cases: Array<[string, string, string]> = [
      ["bare phone", "9876543210", "[PHONE_1]"],
      ["spaced phone", "987 654 3210", "[PHONE_1]"],
      ["+91 phone", "+91 98765 43210", "[PHONE_1]"],
      [
        "bare JWT",
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJmYWtlLXVzZXItMTIzIiwicm9sZSI6ImFub24ifQ.FakeSig_0123456789abcdef",
        "[JWT_1]",
      ],
      [
        "Telegram bot token",
        "1234567890:AAFakeBotToken_0123456789abcdefghij",
        "[TELEGRAM_1]",
      ],
      ["Gemini AQ key", "AQ.FakeGeminiKey_0123456789abcdefghij", "[KEY_1]"],
      [
        "OpenRouter key",
        "sk-or-v1-0123456789abcdef0123456789abcdef",
        "[KEY_1]",
      ],
      ["Supabase secret", "sb_secret_FakeKey_0123456789abcdef", "[KEY_1]"],
      ["Razorpay test key", "rzp_test_FakeKey01234567", "[KEY_1]"],
      ["Stripe webhook", "whsec_0123456789abcdef0123456789abcdef", "[KEY_1]"],
      ["bare mixed token", "aB3k9LmP2qR7vX1yZ8wN4cF6", "[KEY_1]"],
      ["bare 48-char hex", fakeHex48, "[KEY_1]"],
      [
        "private key block",
        "-----BEGIN PRIVATE KEY-----\nFAKE_BODY_0001\n-----END PRIVATE KEY-----",
        "[PRIVATE_KEY_1]",
      ],
    ];

    for (const [label, input, expected] of cases) {
      const result = scrubText(input, new TokenVault());
      expect(result.text, label).toBe(expected);
      expect(result.matches.length, `${label} count`).toBe(1);
    }
  });

  it("handles DB URLs, forward labels, and reversed labels", () => {
    const db = scrubText(
      "DATABASE_URL=postgres://fakeuser:fakepass@localhost:5432/mydb;",
      new TokenVault()
    );
    expect(db.text).toBe("DATABASE_URL=[DB_URL_1];");

    const forward = scrubText(`CRON_SECRET = ${fakeHex48}`, new TokenVault());
    expect(forward.text).toBe("CRON_SECRET = [SECRET_1]");

    const reversed = scrubText(`${fakeHex48} = CRON_SECRET`, new TokenVault());
    expect(reversed.text).toBe("[SECRET_1] = CRON_SECRET");

    const semicolon = scrubText(
      "api_key; myCustomSecret1234",
      new TokenVault()
    );
    expect(semicolon.text).toBe("api_key; [SECRET_1]");
  });

  it("skips common false positives and placeholders", () => {
    const safeInputs = [
      `commit ${fakeSha40}`,
      `sha256: ${fakeHex48}0123456789abcdef`,
      "0123456789abcdef0123456789abcdef",
      "const API_KEY = process.env.API_KEY;",
      "Authorization: Bearer your_access_token_here",
      "password: required",
      "const token = getAuthToken(req);",
      "const ref = getOAuth2AccessTokenHandler;",
      "git@github.com:example-org/repo.git",
      "const mySecretVar = CRON_SECRET",
      "1234567890",
    ];

    for (const sample of safeInputs) {
      const vault = new TokenVault();
      const result = scrubText(sample, vault);
      expect(result.text, sample).toBe(sample);
      expect(result.matches, `${sample} matches`).toEqual([]);
      expect(vault.size, `${sample} vault`).toBe(0);
    }
  });
});