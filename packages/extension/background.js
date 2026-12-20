import { scrubText } from "./vendor/core/index.js";

const STORAGE_KEY = "pii_vault_state_v1";

function emptyState() {
  return {
    entries: [], // Array of [secretValue, token, category?]
    counters: {}, // e.g. { KEY: 2, EMAIL: 1 }
  };
}

function parseCategory(token, storedCategory) {
  if (typeof storedCategory === "string" && storedCategory) {
    return storedCategory;
  }
  const match = /^\[([A-Z0-9_]+)_\d+\]$/.exec(String(token));
  return match ? match[1] : "ITEM";
}

function maskPreview(secret) {
  const s = String(secret);
  if (s.length <= 6) {
    return "••••••";
  }
  if (s.includes("@")) {
    const at = s.lastIndexOf("@");
    const local = s.slice(0, at);
    const domain = s.slice(at + 1);
    const safeLocal = local.length > 2 ? `${local.slice(0, 2)}•••` : "•••";
    return `${safeLocal}@${domain}`;
  }
  if (s.length <= 12) {
    return `••••••••${s.slice(-2)}`;
  }
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

async function loadState() {
  const data = await chrome.storage.session.get(STORAGE_KEY);
  const raw = data[STORAGE_KEY];
  if (!raw || !Array.isArray(raw.entries) || !raw.counters) {
    return emptyState();
  }
  return {
    entries: raw.entries.filter(
      (item) => Array.isArray(item) && item.length >= 2
    ),
    counters: { ...raw.counters },
  };
}

async function saveState(state) {
  await chrome.storage.session.set({ [STORAGE_KEY]: state });
  const verify = await chrome.storage.session.get(STORAGE_KEY);
  const saved = verify[STORAGE_KEY];
  if (!saved || !Array.isArray(saved.entries)) {
    throw new Error("Chrome session storage failed to persist vault state.");
  }
}

function buildMaps(state) {
  const secretToToken = new Map();
  const tokenToSecret = new Map();
  for (const entry of state.entries) {
    const [secret, token] = entry;
    secretToToken.set(secret, token);
    tokenToSecret.set(token, secret);
  }
  return { secretToToken, tokenToSecret };
}

function makeSessionVault(state, secretToToken, tokenToSecret) {
  return {
    mask(value, category) {
      const key = String(value);
      const cat = String(category || "ITEM");
      const existing = secretToToken.get(key);
      if (existing) return existing;

      const currentCount = Object.prototype.hasOwnProperty.call(
        state.counters,
        cat
      )
        ? state.counters[cat]
        : 0;
      const next = currentCount + 1;
      state.counters[cat] = next;

      const token = `[${cat}_${next}]`;
      secretToToken.set(key, token);
      tokenToSecret.set(token, key);
      state.entries.push([key, token, cat]);
      return token;
    },
  };
}

function restoreFromMap(text, tokenToSecret) {
  return text.replace(/\[[A-Z0-9_]+_\d+\]/g, (ticket) => {
    const original = tokenToSecret.get(ticket);
    return original !== undefined ? original : ticket;
  });
}

function formatPublicEntries(entries) {
  return entries
    .map(([secret, token, storedCategory]) => ({
      token,
      category: parseCategory(token, storedCategory),
      preview: maskPreview(secret),
      length: String(secret).length,
    }))
    .reverse(); // Newest locked items at the top
}

// Serialize updates so rapid back-to-back pastes never overwrite each other
let queue = Promise.resolve();
function runExclusive(task) {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) {
    return false;
  }
  if (!message || typeof message.type !== "string") {
    return false;
  }

  runExclusive(async () => {
    if (message.type === "SCRUB") {
      const state = await loadState();
      const prevCount = state.entries.length;
      const { secretToToken, tokenToSecret } = buildMaps(state);
      const result = scrubText(
        String(message.text ?? ""),
        makeSessionVault(state, secretToToken, tokenToSecret)
      );

      const hasNewEntries = state.entries.length !== prevCount;
      const hasMatches =
        Array.isArray(result.matches) && result.matches.length > 0;

      if (hasNewEntries || hasMatches) {
        await saveState(state);
      }

      return {
        ok: true,
        text: result.text,
        matches: Array.isArray(result.matches) ? result.matches : [],
        vaultSize: state.entries.length,
        savedCount: state.entries.length - prevCount,
      };
    }

    if (message.type === "RESTORE") {
      const state = await loadState();
      const { tokenToSecret } = buildMaps(state);
      const restored = restoreFromMap(
        String(message.text ?? ""),
        tokenToSecret
      );

      return {
        ok: true,
        text: restored,
        vaultSize: state.entries.length,
      };
    }

    if (message.type === "GET_STATS") {
      const state = await loadState();
      return {
        ok: true,
        vaultSize: state.entries.length,
      };
    }

    if (message.type === "GET_VAULT") {
      // Only the popup (no sender.tab) may list, reveal, delete, or clear entries
      if (sender.tab) {
        return { ok: false, error: "Vault listing is restricted to the popup." };
      }
      const state = await loadState();
      return {
        ok: true,
        vaultSize: state.entries.length,
        entries: formatPublicEntries(state.entries),
      };
    }

    if (message.type === "REVEAL_ENTRY") {
      if (sender.tab) {
        return { ok: false, error: "Reveal is restricted to the popup." };
      }
      const token = String(message.token ?? "");
      const state = await loadState();
      const found = state.entries.find((entry) => entry[1] === token);
      if (!found) {
        return { ok: false, error: "Token not found in session vault." };
      }
      return { ok: true, token, value: String(found[0]) };
    }

    if (message.type === "DELETE_ENTRY") {
      if (sender.tab) {
        return { ok: false, error: "Delete is restricted to the popup." };
      }
      const token = String(message.token ?? "");
      const state = await loadState();
      const filtered = state.entries.filter((entry) => entry[1] !== token);
      if (filtered.length !== state.entries.length) {
        state.entries = filtered;
        await saveState(state);
      }
      return {
        ok: true,
        vaultSize: state.entries.length,
        entries: formatPublicEntries(state.entries),
      };
    }

    if (message.type === "CLEAR") {
      if (sender.tab) {
        return { ok: false, error: "Clear is restricted to the popup." };
      }
      await chrome.storage.session.remove(STORAGE_KEY);
      return { ok: true, vaultSize: 0, entries: [] };
    }

    return { ok: false, error: "Unknown message type." };
  })
    .then(sendResponse)
    .catch((err) => {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : "Vault operation failed.",
      });
    });

  return true;
});
