import { DEFAULT_DETECTORS, type DetectorRule } from "./detectors.js";
import type { TokenVault } from "./vault.js";

export interface ScrubMatch {
  category: string;
  token: string;
  start: number;
  end: number;
}

export interface ScrubResult {
  text: string;
  matches: ScrubMatch[];
}

interface CandidateMatch {
  category: string;
  priority: number;
  start: number;
  end: number;
  value: string;
}

export function scrubText(
  text: string,
  vault: TokenVault,
  detectors: readonly DetectorRule[] = DEFAULT_DETECTORS
): ScrubResult {
  const candidates: CandidateMatch[] = [];
  const uuidSpans: Array<[number, number]> = [];
  const uuidRegex = /(?<![0-9a-fA-F])[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?![0-9a-fA-F])/g;
  let uuidMatch: RegExpExecArray | null;
  while ((uuidMatch = uuidRegex.exec(text)) !== null) {
    uuidSpans.push([uuidMatch.index, uuidMatch.index + uuidMatch[0].length]);
  }

  for (const rule of detectors) {
    const flags = rule.pattern.flags.includes("g")
      ? rule.pattern.flags
      : `${rule.pattern.flags}g`;
    const regex = new RegExp(rule.pattern.source, flags);

    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const value = match[0];
      if (value.length === 0) {
        regex.lastIndex += 1;
        continue;
      }

      const matchStart = match.index;
      const matchEnd = matchStart + value.length;
      if (
        (rule.category === "CARD" || rule.category === "AADHAAR" || rule.category === "PHONE") &&
        uuidSpans.some(([uStart, uEnd]) => matchStart >= uStart && matchEnd <= uEnd)
      ) {
        continue;
      }
      if (rule.validate && !rule.validate(value)) {
        continue;
      }

      candidates.push({
        category: rule.category,
        priority: rule.priority,
        start: match.index,
        end: match.index + value.length,
        value,
      });
    }
  }

  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const lengthDiff = b.end - b.start - (a.end - a.start);
    if (lengthDiff !== 0) return lengthDiff;
    return a.start - b.start;
  });

  const chosen: CandidateMatch[] = [];
  for (const candidate of candidates) {
    const overlaps = chosen.some(
      (kept) => candidate.start < kept.end && candidate.end > kept.start
    );
    if (!overlaps) {
      chosen.push(candidate);
    }
  }

  chosen.sort((a, b) => a.start - b.start);

  let scrubbed = "";
  let cursor = 0;
  const matches: ScrubMatch[] = [];

  for (const span of chosen) {
    scrubbed += text.slice(cursor, span.start);
    const token = vault.mask(span.value, span.category);
    scrubbed += token;
    matches.push({
      category: span.category,
      token,
      start: span.start,
      end: span.end,
    });
    cursor = span.end;
  }

  scrubbed += text.slice(cursor);

  return { text: scrubbed, matches };
}
