// Reading preferences for Clearline.
// Everything is stored in this browser only (localStorage), never on a server.

const STORAGE_KEY = "clearline.settings.v1";

export const DEFAULTS = {
  fontSize: 20,
  letterSpacing: 0.01,
  wordSpacing: 0.05,
  lineHeight: 1.9,
  lineWidth: 38,
  tint: "cream",
  focusRuler: false,
};

export function loadSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return { ...DEFAULTS, ...stored };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or a full quota: reading still works, settings just do not persist.
  }
}

export function clearSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

// Reading settings become CSS custom properties on :root, so the reading view
// and any future chunk/sentence elements all inherit them.
export function applySettings(settings, root = document.documentElement) {
  root.style.setProperty("--reader-font-size", `${settings.fontSize}px`);
  root.style.setProperty("--reader-letter-spacing", `${settings.letterSpacing}em`);
  root.style.setProperty("--reader-word-spacing", `${settings.wordSpacing}em`);
  root.style.setProperty("--reader-line-height", String(settings.lineHeight));
  root.style.setProperty("--reader-line-width", `${settings.lineWidth}rem`);
  document.body.dataset.tint = settings.tint;
}
