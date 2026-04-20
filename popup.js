const STORAGE_KEY = "messengerTextToTxtSettings";

const DEFAULT_SETTINGS = {
  threshold: 4000,
  mode: "ask",
  language: "vi",
  enabled: true
};

const TEXT = {
  vi: {
    title: "Messenger Text to TXT",
    enabledLabel: "Bật extension",
    thresholdLabel: "Ngưỡng ký tự",
    modeLabel: "Chế độ",
    modeAsk: "Hỏi trước khi chuyển",
    modeAuto: "Tự động chuyển",
    languageLabel: "Ngôn ngữ",
    saveButton: "Lưu cài đặt",
    hint: "Áp dụng cho thao tác paste trong Messenger.",
    saved: "Đã lưu cài đặt.",
    invalidThreshold: "Ngưỡng ký tự phải lớn hơn 0.",
    enabledSaved: "Đã cập nhật trạng thái extension."
  },
  en: {
    title: "Messenger Text to TXT",
    enabledLabel: "Enable extension",
    thresholdLabel: "Character threshold",
    modeLabel: "Mode",
    modeAsk: "Ask before converting",
    modeAuto: "Convert automatically",
    languageLabel: "Language",
    saveButton: "Save settings",
    hint: "Applies to Messenger paste handling.",
    saved: "Settings saved.",
    invalidThreshold: "Character threshold must be greater than 0.",
    enabledSaved: "Extension status updated."
  }
};

const enabledRow = document.getElementById("enabledRow");
const enabledInput = document.getElementById("enabled");
const thresholdInput = document.getElementById("threshold");
const modeSelect = document.getElementById("mode");
const languageSelect = document.getElementById("language");
const saveButton = document.getElementById("saveButton");
const status = document.getElementById("status");

function getBrowserLanguage() {
  return navigator.language && navigator.language.toLowerCase().startsWith("vi") ? "vi" : "en";
}

async function getSettings() {
  const result = await chrome.storage.sync.get(STORAGE_KEY);
  return {
    ...DEFAULT_SETTINGS,
    language: getBrowserLanguage(),
    ...result[STORAGE_KEY]
  };
}

function applyText(language) {
  const text = TEXT[language] || TEXT.en;
  document.documentElement.lang = language;
  document.getElementById("title").textContent = text.title;
  document.getElementById("enabledLabel").textContent = text.enabledLabel;
  document.getElementById("thresholdLabel").textContent = text.thresholdLabel;
  document.getElementById("modeLabel").textContent = text.modeLabel;
  document.getElementById("modeAsk").textContent = text.modeAsk;
  document.getElementById("modeAuto").textContent = text.modeAuto;
  document.getElementById("languageLabel").textContent = text.languageLabel;
  document.getElementById("saveButton").textContent = text.saveButton;
  document.getElementById("hint").textContent = text.hint;
}

function showStatus(message) {
  status.textContent = message;
  window.clearTimeout(showStatus.timeoutId);
  showStatus.timeoutId = window.setTimeout(() => {
    status.textContent = "";
  }, 2000);
}

async function saveSettings(nextSettings, statusMessage) {
  await chrome.storage.sync.set({
    [STORAGE_KEY]: nextSettings
  });

  applyText(nextSettings.language);
  showStatus(statusMessage);
}

async function initialize() {
  const settings = await getSettings();
  enabledInput.checked = settings.enabled;
  thresholdInput.value = String(settings.threshold);
  modeSelect.value = settings.mode;
  languageSelect.value = settings.language;
  applyText(settings.language);
}

languageSelect.addEventListener("change", () => {
  applyText(languageSelect.value);
});

enabledInput.addEventListener("change", async () => {
  const settings = await getSettings();
  const nextSettings = {
    ...settings,
    enabled: enabledInput.checked
  };
  const text = TEXT[nextSettings.language] || TEXT.en;
  await saveSettings(nextSettings, text.enabledSaved);
});

enabledRow.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("label")) {
    return;
  }

  enabledInput.checked = !enabledInput.checked;
  enabledInput.dispatchEvent(new Event("change", { bubbles: true }));
});

saveButton.addEventListener("click", async () => {
  const nextSettings = {
    enabled: enabledInput.checked,
    threshold: Number.parseInt(thresholdInput.value, 10),
    mode: modeSelect.value === "auto" ? "auto" : "ask",
    language: languageSelect.value === "vi" ? "vi" : "en"
  };

  const text = TEXT[nextSettings.language] || TEXT.en;

  if (!Number.isFinite(nextSettings.threshold) || nextSettings.threshold < 1) {
    showStatus(text.invalidThreshold);
    return;
  }

  await saveSettings(nextSettings, text.saved);
});

initialize();
