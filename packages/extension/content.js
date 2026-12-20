(() => {
  const TOAST_ID = "pii-vault-scrubber-toast";
  let toastTimer = null;

  function hasValidRuntime() {
    try {
      return Boolean(chrome?.runtime?.id);
    } catch {
      return false;
    }
  }

  function isContextInvalidated(err) {
    if (!hasValidRuntime()) {
      return true;
    }
    const msg = err instanceof Error ? err.message : String(err ?? "");
    return msg.toLowerCase().includes("extension context invalidated");
  }

  function shorten(text, max = 90) {
    const value = String(text ?? "").trim();
    return value.length > max ? `${value.slice(0, max)}…` : value;
  }

  function findEditableRoot(event) {
    const path =
      typeof event.composedPath === "function" ? event.composedPath() : [];
    const nodes = path.length > 0 ? path : [event.target];

    for (const node of nodes) {
      if (!(node instanceof Element)) {
        continue;
      }
      if (node instanceof HTMLTextAreaElement) {
        return node;
      }
      if (node instanceof HTMLInputElement) {
        const type = (node.type || "text").toLowerCase();
        if (["text", "search", "url", "email"].includes(type)) {
          return node;
        }
      }
      if (node instanceof HTMLElement && node.isContentEditable) {
        let root = node;
        while (root.parentElement && root.parentElement.isContentEditable) {
          root = root.parentElement;
        }
        return root;
      }
    }
    return null;
  }

  function showToast(message, isError = false) {
    if (!document.documentElement) {
      return;
    }
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement("div");
      toast.id = TOAST_ID;
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      Object.assign(toast.style, {
        position: "fixed",
        right: "18px",
        bottom: "18px",
        zIndex: "2147483647",
        maxWidth: "360px",
        padding: "10px 14px",
        background: "#0a0a0c",
        color: "#f4f4f5",
        border: "1px solid #27272a",
        borderRadius: "6px",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.5)",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        fontSize: "12px",
        lineHeight: "1.4",
        pointerEvents: "none",
        opacity: "0",
        transition: "opacity 140ms ease",
      });
      document.documentElement.appendChild(toast);
    }

    toast.style.borderLeft = isError
      ? "3px solid #ef4444"
      : "3px solid #10b981";
    toast.textContent = message;
    toast.style.opacity = "1";

    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(
      () => {
        toast.style.opacity = "0";
      },
      isError ? 4600 : 3200
    );
  }

  function insertTextAtTarget(target, text, savedSelection) {
    if (!target.isConnected) {
      return;
    }

    const normalized = String(text ?? "").replace(/\r\n?/g, "\n");

    if (
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLInputElement
    ) {
      const start = savedSelection?.start ?? target.value.length;
      const end = savedSelection?.end ?? start;
      target.focus();
      try {
        target.setSelectionRange(start, end);
      } catch {
        // Some input types do not allow selection ranges
      }
      const inserted = document.execCommand("insertText", false, normalized);
      if (!inserted) {
        target.setRangeText(normalized, start, end, "end");
        target.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "insertFromPaste",
            data: normalized,
          })
        );
      }
      return;
    }

    const savedRange = savedSelection?.range;
    if (savedRange && !target.contains(savedRange.commonAncestorContainer)) {
      return;
    }

    target.focus();
    const selection = window.getSelection();
    if (selection && savedRange) {
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }

    const lines = normalized.split("\n");
    if (lines.length === 1) {
      const inserted = document.execCommand("insertText", false, normalized);
      if (inserted) {
        return;
      }
    } else {
      let wroteAny = false;
      let failed = false;
      for (let i = 0; i < lines.length; i += 1) {
        if (i > 0) {
          const broke =
            document.execCommand("insertLineBreak") ||
            document.execCommand("insertText", false, "\n");
          if (!broke) {
            failed = true;
            break;
          }
          wroteAny = true;
        }
        if (lines[i].length > 0) {
          if (!document.execCommand("insertText", false, lines[i])) {
            failed = true;
            break;
          }
          wroteAny = true;
        }
      }
      if (!failed) {
        return;
      }
      if (wroteAny) {
        // Avoid duplicating lines that already landed in the editor
        target.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "insertFromPaste",
            data: normalized,
          })
        );
        return;
      }
    }

    // Fallback when execCommand returns false before writing anything
    if (selection && savedRange) {
      savedRange.deleteContents();
      const fragment = document.createDocumentFragment();
      lines.forEach((line, idx) => {
        if (idx > 0) {
          fragment.appendChild(document.createElement("br"));
        }
        if (line.length > 0) {
          fragment.appendChild(document.createTextNode(line));
        }
      });
      const lastNode = fragment.lastChild;
      savedRange.insertNode(fragment);
      if (lastNode) {
        savedRange.setStartAfter(lastNode);
        savedRange.collapse(true);
        selection.removeAllRanges();
        selection.addRange(savedRange);
      }
      target.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: "insertFromPaste",
          data: normalized,
        })
      );
    }
  }

  function sendOnce(text) {
    return new Promise((resolve, reject) => {
      if (!hasValidRuntime()) {
        reject(new Error("Extension context invalidated."));
        return;
      }
      try {
        chrome.runtime.sendMessage({ type: "SCRUB", text }, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(response);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async function sendScrubMessage(text) {
    try {
      return await sendOnce(text);
    } catch (err) {
      if (isContextInvalidated(err)) {
        throw err;
      }
      // Retry once if the MV3 service worker was waking from idle
      await new Promise((resolve) => setTimeout(resolve, 150));
      return sendOnce(text);
    }
  }

  document.addEventListener(
    "paste",
    (event) => {
      if (event.defaultPrevented || !event.clipboardData) {
        return;
      }

      const target = findEditableRoot(event);
      if (!target) {
        return;
      }
      if (
        (target instanceof HTMLTextAreaElement ||
          target instanceof HTMLInputElement) &&
        (target.readOnly || target.disabled)
      ) {
        return;
      }

      const text = event.clipboardData.getData("text/plain");
      if (!text) {
        return;
      }

      let savedSelection = null;
      if (
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLInputElement
      ) {
        savedSelection = {
          start: target.selectionStart,
          end: target.selectionEnd,
        };
      } else {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          savedSelection = {
            range: selection.getRangeAt(0).cloneRange(),
          };
        }
      }

      // Block raw paste synchronously so secrets never hit the editor first
      event.preventDefault();
      event.stopImmediatePropagation();

      sendScrubMessage(text)
        .then((response) => {
          if (!response || !response.ok) {
            const reason = response?.error || "Empty response from vault.";
            console.warn("[PII Vault Scrubber]", reason);
            showToast(
              `PII Vault error — paste blocked (${shorten(reason)}).`,
              true
            );
            return;
          }

          insertTextAtTarget(target, response.text, savedSelection);

          if (Array.isArray(response.matches) && response.matches.length > 0) {
            const categories = [
              ...new Set(response.matches.map((m) => m.category)),
            ].join(", ");
            const label =
              response.matches.length === 1 ? "match" : "matches";
            showToast(
              `Masked ${response.matches.length} ${label} (${categories}) · kept in RAM only`
            );
          }
        })
        .catch((err) => {
          if (isContextInvalidated(err)) {
            showToast(
              "Extension was reloaded — refresh this tab (F5) to reconnect.",
              true
            );
            return;
          }
          console.warn("[PII Vault Scrubber]", err);
          const detail =
            err instanceof Error ? err.message : "Worker unreachable.";
          showToast(
            `PII Vault error — paste blocked (${shorten(detail)}). Check service worker.`,
            true
          );
        });
    },
    true
  );
})();
