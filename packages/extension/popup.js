const vaultCountEl = document.getElementById("vault-count");
const vaultListEl = document.getElementById("vault-list");
const vaultListMetaEl = document.getElementById("vault-list-meta");
const inputEl = document.getElementById("input-text");
const outputEl = document.getElementById("output-text");
const statusEl = document.getElementById("status");
const scrubBtn = document.getElementById("scrub-btn");
const restoreBtn = document.getElementById("restore-btn");
const copyBtn = document.getElementById("copy-btn");
const clearBtn = document.getElementById("clear-btn");

const TICKET_PATTERN = /\[[A-Z0-9_]+_\d+\]/;
const revealedValues = new Map(); // token -> raw value (popup RAM only)

function updateVaultCount(count) {
  vaultCountEl.textContent = `${count} locked`;
  vaultListMetaEl.textContent =
    count === 0 ? "Session RAM" : `${count} saved in RAM`;
}

function setStatus(message) {
  statusEl.textContent = message;
  statusEl.title = message;
}

function sendMessage(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (response) => {
      if (chrome.runtime.lastError) {
        resolve({
          ok: false,
          error:
            chrome.runtime.lastError.message ||
            "Background worker unavailable.",
        });
        return;
      }
      resolve(response || { ok: false, error: "Empty response from vault." });
    });
  });
}

function renderVaultEntries(entries) {
  vaultListEl.textContent = "";

  if (!Array.isArray(entries) || entries.length === 0) {
    revealedValues.clear();
    const empty = document.createElement("div");
    empty.className = "vault-empty";
    empty.textContent =
      "No locked items yet. Paste into an AI chat or click Scrub.";
    vaultListEl.appendChild(empty);
    return;
  }

  for (const entry of entries) {
    const row = document.createElement("div");
    row.className = "vault-row";

    const tokenBtn = document.createElement("button");
    tokenBtn.type = "button";
    tokenBtn.className = "vault-token";
    tokenBtn.textContent = entry.token;
    tokenBtn.title = "Click to copy token placeholder";
    tokenBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(entry.token);
        setStatus(`Copied ${entry.token} to clipboard.`);
      } catch {
        setStatus(`Copy failed for ${entry.token}.`);
      }
    });

    const valueEl = document.createElement("span");
    const isRevealed = revealedValues.has(entry.token);
    valueEl.className = isRevealed ? "vault-value revealed" : "vault-value";
    valueEl.textContent = isRevealed
      ? revealedValues.get(entry.token)
      : entry.preview;
    valueEl.title = `${entry.category} (${entry.length} chars)`;

    const revealBtn = document.createElement("button");
    revealBtn.type = "button";
    revealBtn.className = "vault-action";
    revealBtn.textContent = isRevealed ? "Hide" : "Show";
    revealBtn.addEventListener("click", async () => {
      if (revealedValues.has(entry.token)) {
        revealedValues.delete(entry.token);
        valueEl.className = "vault-value";
        valueEl.textContent = entry.preview;
        revealBtn.textContent = "Show";
        return;
      }
      const res = await sendMessage({
        type: "REVEAL_ENTRY",
        token: entry.token,
      });
      if (!res.ok) {
        setStatus(res.error);
        return;
      }
      revealedValues.set(entry.token, res.value);
      valueEl.className = "vault-value revealed";
      valueEl.textContent = res.value;
      revealBtn.textContent = "Hide";
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "vault-action remove";
    deleteBtn.textContent = "×";
    deleteBtn.title = `Remove ${entry.token} from session vault`;
    deleteBtn.addEventListener("click", async () => {
      revealedValues.delete(entry.token);
      const res = await sendMessage({
        type: "DELETE_ENTRY",
        token: entry.token,
      });
      if (!res.ok) {
        setStatus(res.error);
        return;
      }
      updateVaultCount(res.vaultSize);
      renderVaultEntries(res.entries);
      setStatus(`Removed ${entry.token} from session vault.`);
    });

    row.append(tokenBtn, valueEl, revealBtn, deleteBtn);
    vaultListEl.appendChild(row);
  }
}

async function refreshVault() {
  const res = await sendMessage({ type: "GET_VAULT" });
  if (!res.ok) {
    setStatus(res.error);
    return;
  }
  updateVaultCount(res.vaultSize);
  renderVaultEntries(res.entries);
}

scrubBtn.addEventListener("click", async () => {
  const text = inputEl.value;
  if (!text.trim()) {
    setStatus("Paste some text first.");
    return;
  }

  const res = await sendMessage({ type: "SCRUB", text });
  if (!res.ok) {
    setStatus(res.error);
    return;
  }

  outputEl.value = res.text;
  await refreshVault();

  if (!Array.isArray(res.matches) || res.matches.length === 0) {
    setStatus("No known secrets or PII found.");
    return;
  }

  const categories = [...new Set(res.matches.map((m) => m.category))].join(
    ", "
  );
  const label = res.matches.length === 1 ? "match" : "matches";
  const saveNote =
    res.savedCount > 0 ? `${res.savedCount} saved` : "reused from vault";
  setStatus(`Masked ${res.matches.length} ${label}: ${categories} (${saveNote})`);
});

restoreBtn.addEventListener("click", async () => {
  const inputText = inputEl.value;
  const outputText = outputEl.value;

  if (!inputText.trim() && !outputText.trim()) {
    setStatus("Paste text with tokens first.");
    return;
  }

  const source = TICKET_PATTERN.test(inputText)
    ? inputText
    : TICKET_PATTERN.test(outputText)
      ? outputText
      : null;

  if (source === null) {
    setStatus("No [TOKEN_N] placeholders found to restore.");
    return;
  }

  const res = await sendMessage({ type: "RESTORE", text: source });
  if (!res.ok) {
    setStatus(res.error);
    return;
  }

  updateVaultCount(res.vaultSize);

  if (res.vaultSize === 0) {
    outputEl.value = source;
    setStatus("Vault is empty — nothing to restore.");
    return;
  }

  outputEl.value = res.text;

  if (res.text === source) {
    setStatus("No matching vault tokens found.");
    return;
  }

  setStatus("Restored tokens from session vault.");
});

copyBtn.addEventListener("click", async () => {
  const text = outputEl.value;
  if (!text) {
    setStatus("Nothing in Output to copy.");
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    setStatus("Copied Output to clipboard.");
  } catch {
    setStatus("Copy failed — select Output and press Ctrl+C.");
  }
});

clearBtn.addEventListener("click", async () => {
  const res = await sendMessage({ type: "CLEAR" });
  if (!res.ok) {
    setStatus(res.error);
    return;
  }

  revealedValues.clear();
  inputEl.value = "";
  outputEl.value = "";
  updateVaultCount(0);
  renderVaultEntries([]);
  setStatus("Session vault cleared from RAM.");
});

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "session" && changes.pii_vault_state_v1) {
      refreshVault();
    }
  });
}

refreshVault();
