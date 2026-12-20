import { describe, it, expect } from "vitest";
import { TokenVault } from "./vault.js";
import { scrubText } from "./scrubber.js";

describe("scrubText", () => {
  it("masks all supported secrets, keeps variable names, and restores cleanly", () => {
    const vault = new TokenVault();
    const sample = [
      'const STRIPE_KEY = "sk_test_51ExampleFakeKey00001";',
      "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyIjoiZGV2In0.signature123456",
      "Email: dev@example.com",
      "Card: 4242 4242 4242 4242",
      "Aadhaar: 2341 2341 2346",
      "PAN: ABCDE1234F",
      "Phone: +91 98765 43210",
    ].join("\n");

    const result = scrubText(sample, vault);

    expect(result.text).toBe(
      [
        'const STRIPE_KEY = "[KEY_1]";',
        "Authorization: Bearer [JWT_1]",
        "Email: [EMAIL_1]",
        "Card: [CARD_1]",
        "Aadhaar: [AADHAAR_1]",
        "PAN: [PAN_1]",
        "Phone: [PHONE_1]",
      ].join("\n")
    );
    expect(result.matches.map((m) => m.category)).toEqual([
      "KEY",
      "JWT",
      "EMAIL",
      "CARD",
      "AADHAAR",
      "PAN",
      "PHONE",
    ]);
    expect(vault.size).toBe(7);
    expect(vault.restore(result.text)).toBe(sample);
  });

  it("ignores fake card numbers and invalid Aadhaar checksums", () => {
    const vault = new TokenVault();
    const input =
      "Order: 4242 4242 4242 4243, Ref: 0000 0000 0000 0000, BadID: 2341 2341 2347";

    const result = scrubText(input, vault);

    expect(result.text).toBe(input);
    expect(result.matches).toEqual([]);
    expect(vault.size).toBe(0);
  });

  it("reuses tickets for repeated values and keeps raw secrets out of matches", () => {
    const vault = new TokenVault();
    const input = "Owner: dev@example.com, Backup: dev@example.com";

    const result = scrubText(input, vault);

    expect(result.text).toBe("Owner: [EMAIL_1], Backup: [EMAIL_1]");
    expect(vault.size).toBe(1);
    expect(JSON.stringify(result.matches)).not.toContain("dev@example.com");
  });
});
