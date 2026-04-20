const STORAGE_KEY = "messengerTextToTxtSettings";
const DEFAULT_SETTINGS = {
  threshold: 4000,
  mode: "ask",
  language: getBrowserLanguage(),
  enabled: true
};

const TEXT = {
  vi: {
    title: "Đoạn text quá dài",
    body: "Bạn vừa paste nội dung vượt ngưỡng. Bạn có muốn chuyển nó thành file .txt để đính kèm không?",
    fileNameLabel: "Tên file",
    autoLabel: "Luôn tự động đổi sang .txt cho các lần sau",
    convert: "Đổi sang .txt",
    keep: "Giữ làm text",
    cancel: "Hủy",
    attachFailed: "Không thể dán hoặc đính kèm file .txt vào Messenger.",
    restored: "Đã giữ nguyên nội dung text.",
    fallbackChatName: "message",
    fileSuffix: "txt"
  },
  en: {
    title: "Long text detected",
    body: "You pasted content beyond the limit. Do you want to convert it into a .txt attachment?",
    fileNameLabel: "File name",
    autoLabel: "Always auto-convert to .txt next time",
    convert: "Convert to .txt",
    keep: "Keep as text",
    cancel: "Cancel",
    attachFailed: "Could not paste or attach the .txt file in Messenger.",
    restored: "Text was kept in the composer.",
    fallbackChatName: "message",
    fileSuffix: "txt"
  }
};

let activeModal = null;
let latestComposer = null;
let cachedSettings = { ...DEFAULT_SETTINGS };

function getBrowserLanguage() {
  return navigator.language && navigator.language.toLowerCase().startsWith("vi") ? "vi" : "en";
}

function isSupportedMessengerPage() {
  const host = window.location.hostname;
  const path = window.location.pathname;

  if (host.includes("messenger.com")) {
    return true;
  }

  if (host.includes("facebook.com")) {
    return path === "/messages" || path.startsWith("/messages/");
  }

  return false;
}

function isMessengerComposer(target) {
  if (!(target instanceof HTMLElement) || !target.isContentEditable) {
    return false;
  }

  const role = target.getAttribute("role");
  const ariaLabel = (target.getAttribute("aria-label") || "").toLowerCase();

  if (role === "textbox") {
    return true;
  }

  return ariaLabel.includes("message") || ariaLabel.includes("tin nhắn");
}

async function loadSettings() {
  const result = await chrome.storage.sync.get(STORAGE_KEY);
  cachedSettings = {
    ...DEFAULT_SETTINGS,
    ...result[STORAGE_KEY]
  };
  return cachedSettings;
}

async function getSettings() {
  return loadSettings();
}

function getCurrentSettings() {
  return cachedSettings;
}

function getText(language) {
  return TEXT[language] || TEXT.en;
}

function sanitizeBaseFileName(name, fallback) {
  const sanitized = String(name || "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/g, "");

  return sanitized || fallback;
}

function normalizeUserFileBaseName(name, fallback) {
  return sanitizeBaseFileName(name, fallback).replace(/\.txt$/i, "");
}

function getTimestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate())
  ].join("-") + "-" + [pad(now.getHours()), pad(now.getMinutes()), pad(now.getSeconds())].join("");
}

function getChatName(text) {
  const selectors = [
    '[role="main"] header h1',
    'header h1',
    '[aria-level="1"]',
    '[role="main"] [dir="auto"]'
  ];

  for (const selector of selectors) {
    const node = document.querySelector(selector);
    const value = node && node.textContent ? node.textContent.trim() : "";
    if (value && value.length <= 120) {
      return sanitizeBaseFileName(value, text.fallbackChatName);
    }
  }

  return text.fallbackChatName;
}

function buildAutoFileName(language) {
  const text = getText(language);
  return `${getChatName(text)}-${getTimestamp()}.${text.fileSuffix}`;
}

function removeModal() {
  if (activeModal) {
    activeModal.remove();
    activeModal = null;
  }
}

function focusComposer(composer) {
  if (composer instanceof HTMLElement) {
    composer.focus();
  }
}

function cloneSelectionRanges(selection) {
  if (!selection || selection.rangeCount === 0) {
    return [];
  }

  const ranges = [];
  for (let index = 0; index < selection.rangeCount; index += 1) {
    ranges.push(selection.getRangeAt(index).cloneRange());
  }
  return ranges;
}

function restoreSelectionRanges(ranges, composer) {
  focusComposer(composer);
  const selection = window.getSelection();
  if (!selection) {
    return;
  }

  selection.removeAllRanges();
  for (const range of ranges) {
    selection.addRange(range);
  }
}

function insertPlainTextAtSelection(composer, plainText) {
  const normalized = plainText.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  focusComposer(composer);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line) {
      document.execCommand("insertText", false, line);
    }

    if (index < lines.length - 1) {
      document.execCommand("insertLineBreak");
    }
  }
}

function getComposerPlainText(composer) {
  return composer.innerText ?? composer.textContent ?? "";
}

function setComposerPlainText(composer, nextText) {
  focusComposer(composer);
  composer.textContent = nextText;
  composer.dispatchEvent(new InputEvent("input", {
    bubbles: true,
    inputType: "insertReplacementText",
    data: nextText
  }));
}

function restoreComposerDraft(composer, draftText) {
  setComposerPlainText(composer, draftText);
}

function getAttachmentInput(composer) {
  const scopes = [
    composer.closest('[role="main"]'),
    composer.parentElement,
    composer.closest('[role="grid"]'),
    document
  ].filter(Boolean);

  for (const scope of scopes) {
    const inputs = Array.from(scope.querySelectorAll('input[type="file"]'));
    const visibleInput = inputs.find((input) => {
      if (!(input instanceof HTMLInputElement) || input.disabled) {
        return false;
      }

      const accept = (input.accept || "").toLowerCase();
      return !accept || accept.includes("*") || accept.includes("text") || accept.includes("image") || accept.includes("video") || accept.includes("file");
    });

    if (visibleInput) {
      return visibleInput;
    }
  }

  return null;
}

function getDropTargets(composer) {
  const scopes = [
    composer,
    composer.parentElement,
    composer.closest('[role="main"]'),
    document.body
  ].filter(Boolean);

  const ordered = [];
  for (const scope of scopes) {
    if (!ordered.includes(scope)) {
      ordered.push(scope);
    }
  }

  return ordered;
}

function createTextFile(fileName, plainText) {
  return new File([plainText], fileName, {
    type: "text/plain",
    lastModified: Date.now()
  });
}

function buildPasteEvent(dataTransfer) {
  try {
    const clipboardEvent = new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
      clipboardData: dataTransfer
    });

    if (!clipboardEvent.clipboardData) {
      Object.defineProperty(clipboardEvent, "clipboardData", {
        value: dataTransfer
      });
    }

    return clipboardEvent;
  } catch (error) {
    const event = new Event("paste", {
      bubbles: true,
      cancelable: true
    });

    Object.defineProperty(event, "clipboardData", {
      value: dataTransfer
    });

    return event;
  }
}

function buildDragEvent(type, dataTransfer) {
  try {
    const dragEvent = new DragEvent(type, {
      bubbles: true,
      cancelable: true,
      dataTransfer
    });

    if (!dragEvent.dataTransfer) {
      Object.defineProperty(dragEvent, "dataTransfer", {
        value: dataTransfer
      });
    }

    return dragEvent;
  } catch (error) {
    const event = new Event(type, {
      bubbles: true,
      cancelable: true
    });

    Object.defineProperty(event, "dataTransfer", {
      value: dataTransfer
    });

    return event;
  }
}

function waitForComposerMutation(composer) {
  const root = composer.closest('[role="main"]') || composer;

  return new Promise((resolve) => {
    let finished = false;
    const observer = new MutationObserver((mutations) => {
      const hasRelevantMutation = mutations.some((mutation) => mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0);
      if (hasRelevantMutation) {
        finish(true);
      }
    });

    const finish = (value) => {
      if (finished) {
        return;
      }

      finished = true;
      observer.disconnect();
      window.clearTimeout(timeoutId);
      resolve(value);
    };

    const timeoutId = window.setTimeout(() => finish(false), 450);
    observer.observe(root, { childList: true, subtree: true });
  });
}

async function tryPasteFileIntoComposer(composer, file) {
  focusComposer(composer);

  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file);
  const pasteEvent = buildPasteEvent(dataTransfer);
  const mutationPromise = waitForComposerMutation(composer);
  const dispatchResult = composer.dispatchEvent(pasteEvent);
  const mutated = await mutationPromise;

  return mutated || dispatchResult === false;
}

async function tryDropFileIntoComposer(composer, file) {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file);
  const targets = getDropTargets(composer);

  for (const target of targets) {
    if (!(target instanceof HTMLElement)) {
      continue;
    }

    const mutationPromise = waitForComposerMutation(composer);
    const dragEnterResult = target.dispatchEvent(buildDragEvent("dragenter", dataTransfer));
    const dragOverResult = target.dispatchEvent(buildDragEvent("dragover", dataTransfer));
    const dropResult = target.dispatchEvent(buildDragEvent("drop", dataTransfer));
    const mutated = await mutationPromise;

    if (mutated || dragEnterResult === false || dragOverResult === false || dropResult === false) {
      return true;
    }
  }

  return false;
}

function attachTextFileViaInput(composer, file, language) {
  const input = getAttachmentInput(composer);
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(getText(language).attachFailed);
  }

  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file);
  input.files = dataTransfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function attachTextFile(composer, fileName, plainText, language) {
  const file = createTextFile(fileName, plainText);
  const pasted = await tryPasteFileIntoComposer(composer, file);

  if (pasted) {
    return;
  }

  const dropped = await tryDropFileIntoComposer(composer, file);

  if (dropped) {
    return;
  }

  attachTextFileViaInput(composer, file, language);
}

async function convertPasteToFile({ composer, plainText, fileName, persistAuto, previousDraft }) {
  const settings = persistAuto ? await getSettings() : getCurrentSettings();
  if (persistAuto) {
    const nextSettings = {
      ...settings,
      mode: "auto"
    };
    await chrome.storage.sync.set({
      [STORAGE_KEY]: nextSettings
    });
    cachedSettings = nextSettings;
  }

  await attachTextFile(composer, fileName, plainText, settings.language);
  restoreComposerDraft(composer, previousDraft);
}

function showToast(message) {
  console.info("[Messenger Text to TXT]", message);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showModal({ composer, plainText, settings, restoreSelection, previousDraft }) {
  removeModal();
  latestComposer = composer;

  const text = getText(settings.language);
  const overlay = document.createElement("div");
  overlay.id = "messenger-text-to-txt-overlay";

  const modal = document.createElement("div");
  modal.id = "messenger-text-to-txt-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");

  const initialFileName = buildAutoFileName(settings.language);

  modal.innerHTML = `
    <h2>${text.title}</h2>
    <p>${text.body}</p>
    <label for="messenger-text-to-txt-filename">${text.fileNameLabel}</label>
    <input id="messenger-text-to-txt-filename" type="text" value="${escapeHtml(initialFileName)}" />
    <label class="mttt-checkbox">
      <input id="messenger-text-to-txt-auto" type="checkbox" />
      <span>${text.autoLabel}</span>
    </label>
    <div class="mttt-actions">
      <button id="messenger-text-to-txt-convert" type="button">${text.convert}</button>
      <button id="messenger-text-to-txt-keep" type="button">${text.keep}</button>
      <button id="messenger-text-to-txt-cancel" type="button">${text.cancel}</button>
    </div>
  `;

  overlay.appendChild(modal);
  document.documentElement.appendChild(overlay);
  activeModal = overlay;

  const input = modal.querySelector("#messenger-text-to-txt-filename");
  const autoCheckbox = modal.querySelector("#messenger-text-to-txt-auto");
  const convertButton = modal.querySelector("#messenger-text-to-txt-convert");
  const keepButton = modal.querySelector("#messenger-text-to-txt-keep");
  const cancelButton = modal.querySelector("#messenger-text-to-txt-cancel");

  if (input instanceof HTMLInputElement) {
    input.focus();
    input.select();
  }

  convertButton?.addEventListener("click", async () => {
    try {
      const safeName = normalizeUserFileBaseName(input instanceof HTMLInputElement ? input.value : initialFileName, text.fallbackChatName);
      await convertPasteToFile({
        composer,
        plainText,
        fileName: `${safeName}.${text.fileSuffix}`,
        persistAuto: Boolean(autoCheckbox instanceof HTMLInputElement && autoCheckbox.checked),
        previousDraft
      });
      removeModal();
    } catch (error) {
      alert(error instanceof Error ? error.message : text.attachFailed);
      restoreSelection();
      insertPlainTextAtSelection(composer, plainText);
      removeModal();
    }
  });

  keepButton?.addEventListener("click", () => {
    removeModal();
    restoreSelection();
    insertPlainTextAtSelection(composer, plainText);
    showToast(text.restored);
  });

  cancelButton?.addEventListener("click", () => {
    removeModal();
    focusComposer(composer);
  });

  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      removeModal();
      focusComposer(composer);
    }
  });
}

document.addEventListener("paste", (event) => {
  if (!isSupportedMessengerPage() || activeModal) {
    return;
  }

  const composer = event.target instanceof HTMLElement ? event.target.closest('[contenteditable="true"]') : null;
  if (!(composer instanceof HTMLElement) || !isMessengerComposer(composer)) {
    return;
  }

  const clipboardText = event.clipboardData?.getData("text/plain");
  if (!clipboardText) {
    return;
  }

  const settings = getCurrentSettings();
  if (!settings.enabled || clipboardText.length <= settings.threshold) {
    return;
  }

  const selectionRanges = cloneSelectionRanges(window.getSelection());
  const previousDraft = getComposerPlainText(composer);
  const restoreSelection = () => restoreSelectionRanges(selectionRanges, composer);

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  if (settings.mode === "auto") {
    void (async () => {
      try {
        await convertPasteToFile({
          composer,
          plainText: clipboardText,
          fileName: buildAutoFileName(settings.language),
          persistAuto: false,
          previousDraft
        });
      } catch (error) {
        alert(error instanceof Error ? error.message : getText(settings.language).attachFailed);
        restoreSelection();
        insertPlainTextAtSelection(composer, clipboardText);
      }
    })();
    return;
  }

  showModal({
    composer,
    plainText: clipboardText,
    settings,
    restoreSelection,
    previousDraft
  });
}, true);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" || !changes[STORAGE_KEY]) {
    return;
  }

  cachedSettings = {
    ...DEFAULT_SETTINGS,
    ...changes[STORAGE_KEY].newValue
  };
});

void loadSettings();

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && activeModal) {
    event.stopPropagation();
    removeModal();
    focusComposer(latestComposer);
  }
}, true);
