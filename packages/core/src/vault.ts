export class TokenVault {
  private readonly valueToToken = new Map<string, string>();
  private readonly tokenToValue = new Map<string, string>();
  private readonly counters = new Map<string, number>();

  mask(value: string, category: string): string {
    const existing = this.valueToToken.get(value);
    if (existing) {
      return existing;
    }

    const label =
      category
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "") || "SECRET";

    const nextNumber = (this.counters.get(label) ?? 0) + 1;
    this.counters.set(label, nextNumber);

    const token = `[${label}_${nextNumber}]`;
    this.valueToToken.set(value, token);
    this.tokenToValue.set(token, value);
    return token;
  }

  resolve(token: string): string | undefined {
    return this.tokenToValue.get(token);
  }

  restore(text: string): string {
    return text.replace(/\[[A-Z0-9_]+_\d+\]/g, (match) => {
      return this.tokenToValue.get(match) ?? match;
    });
  }

  get size(): number {
    return this.valueToToken.size;
  }

  clear(): void {
    this.valueToToken.clear();
    this.tokenToValue.clear();
    this.counters.clear();
  }
}
