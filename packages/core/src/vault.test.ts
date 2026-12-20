import { describe, it, expect } from "vitest";
import { TokenVault } from "./vault.js";

describe("TokenVault", () => {
  it("reuses the same ticket when the same secret appears twice", () => {
    const vault = new TokenVault();
    const first = vault.mask("sk_live_abc123", "KEY");
    const second = vault.mask("sk_live_abc123", "KEY");
    const third = vault.mask("sk_live_xyz999", "KEY");

    expect(first).toBe("[KEY_1]");
    expect(second).toBe("[KEY_1]");
    expect(third).toBe("[KEY_2]");
    expect(vault.size).toBe(2);
  });

  it("restores known tickets and ignores unrelated brackets", () => {
    const vault = new TokenVault();
    const emailTicket = vault.mask("alex@example.com", "EMAIL");
    const secretTicket = vault.mask("p@ss$$word$1", "KEY");

    const aiReply = `Sent ${secretTicket} to ${emailTicket}. Note: [TODO_1] still pending.`;
    expect(vault.restore(aiReply)).toBe(
      "Sent p@ss$$word$1 to alex@example.com. Note: [TODO_1] still pending."
    );
  });

  it("wipes everything on clear()", () => {
    const vault = new TokenVault();
    const ticket = vault.mask("1234-5678", "ID");
    vault.clear();

    expect(vault.size).toBe(0);
    expect(vault.resolve(ticket)).toBeUndefined();
    expect(vault.restore(`Value: ${ticket}`)).toBe(`Value: ${ticket}`);
  });
});
