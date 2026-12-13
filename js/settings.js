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
  boldFirst: 0, // 0 off · 1 light · 2 strong
  contrast: "default", // default | high
  fontFamily: "legible", // legible | sans | serif
  chunkLines: false,
  rate: 1,
  pitch: 1,
  langMode: "auto", // auto | ko | en
  voiceKo: "",
  voiceEn: "",
  focusView: false,
  colorVision: "off", // off | redgreen | blueyellow | mono
  keepText: true, // remember the last text and position on this device
};

export const TINTS = [
  { id: "cream", label: "Cream", note: "warm, no glare" },
  { id: "peach", label: "Peach", note: "Irlen-friendly warm tint" },
  { id: "mint", label: "Mint", note: "cool, low glare" },
  { id: "lilac", label: "Lilac", note: "for visual stress" },
  { id: "blue", label: "Blue", note: "high-tint option" },
  { id: "dusk", label: "Dusk", note: "dim warm grey, for light sensitivity" },
  { id: "slate", label: "Slate", note: "dark, for night reading" },
  { id: "none", label: "Paper", note: "pure white" },
];

// Tints with a dark page. The rest of the app follows them, so a dark reading
// view is never framed by a bright screen.
export const DARK_TINTS = ["dusk", "slate"];

// Colour-vision modes. Each one moves the highlights onto hues that stay apart
// for that kind of colour vision, and also marks them with shape: underline,
// weight and outline. A highlight that only differs by colour is invisible to
// someone who cannot see that colour.
export const COLOR_VISION = [
  { id: "off", label: "Standard" },
  { id: "redgreen", label: "Red-green safe" },
  { id: "blueyellow", label: "Blue-yellow safe" },
  { id: "mono", label: "No colour" },
];

// One tap instead of eight sliders. Each profile is a whole reading setup:
// the point of the app is that the *combinations* are what help, not one setting.
export const PRESETS = [
  {
    id: "night",
    label: "Late-night phone",
    short: "Dark page · short lines",
    hint: "Small screen in bed: a dark warm page, bigger text, short lines.",
    settings: {
      fontSize: 22,
      letterSpacing: 0.02,
      wordSpacing: 0.08,
      lineHeight: 2,
      lineWidth: 30,
      tint: "slate",
      focusRuler: false,
      boldFirst: 0,
      contrast: "default",
      chunkLines: false,
    },
  },
  {
    id: "dyslexia",
    label: "Dyslexia-friendly",
    short: "Wide spacing · bold starts",
    hint: "Wide letter and word spacing, room between lines, first letters bolded.",
    settings: {
      fontSize: 22,
      letterSpacing: 0.1,
      wordSpacing: 0.24,
      lineHeight: 2.2,
      lineWidth: 32,
      tint: "cream",
      focusRuler: false,
      boldFirst: 1,
      contrast: "default",
      chunkLines: false,
    },
  },
  {
    id: "lowvision",
    label: "Low vision",
    short: "30 px · high contrast",
    hint: "Largest text, short lines, maximum contrast, one line at a time.",
    settings: {
      fontSize: 30,
      letterSpacing: 0.04,
      wordSpacing: 0.12,
      lineHeight: 2.1,
      lineWidth: 26,
      tint: "none",
      focusRuler: true,
      boldFirst: 2,
      contrast: "high",
      chunkLines: false,
    },
  },
  {
    id: "focus",
    label: "Attention / ADHD",
    short: "One sentence lit · chunked",
    hint: "One sentence at a time, chunked into lines, everything else dimmed.",
    settings: {
      fontSize: 21,
      letterSpacing: 0.03,
      wordSpacing: 0.1,
      lineHeight: 2,
      lineWidth: 30,
      tint: "mint",
      focusRuler: true,
      boldFirst: 0,
      contrast: "default",
      chunkLines: true,
    },
  },
  {
    id: "light",
    label: "Light sensitivity",
    short: "Dim page · no bright white",
    hint: "No bright white anywhere: a dim warm page, calmer contrast, generous spacing.",
    settings: {
      fontSize: 20,
      letterSpacing: 0.05,
      wordSpacing: 0.14,
      lineHeight: 2.1,
      lineWidth: 34,
      tint: "dusk",
      focusRuler: false,
      boldFirst: 0,
      contrast: "default",
      chunkLines: false,
    },
  },
];

export const FONT_STACKS = {
  legible: 'Verdana, Tahoma, "Segoe UI", system-ui, sans-serif',
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif',
  serif: '"Iowan Old Style", Georgia, "Nanum Myeongjo", "Apple SD Gothic Neo", serif',
};

// Bounds for every numeric setting, matching the range inputs in index.html.
// A stored value outside its range is replaced by the default instead of being
// handed to CSS ("font-size: huge" is not a reading experience).
const NUMERIC_BOUNDS = {
  fontSize: [14, 40],
  letterSpacing: [0, 0.24],
  wordSpacing: [0, 0.6],
  lineHeight: [1.2, 2.8],
  lineWidth: [20, 70],
  boldFirst: [0, 2],
  rate: [0.6, 1.8],
  pitch: [0.6, 1.6],
};

export function loadSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const merged = { ...DEFAULTS, ...(stored && typeof stored === "object" ? stored : {}) };
    // Repair anything a previous version may have written (an early build could
    // store NaN for the tint), so a bad value cannot leave a dead control.
    for (const [key, [min, max]] of Object.entries(NUMERIC_BOUNDS)) {
      const value = Number(merged[key]);
      if (!Number.isFinite(value) || value < min || value > max) merged[key] = DEFAULTS[key];
    }
    if (!TINTS.some((tint) => tint.id === merged.tint)) merged.tint = DEFAULTS.tint;
    if (merged.contrast !== "high" && merged.contrast !== "default") merged.contrast = DEFAULTS.contrast;
    if (!FONT_STACKS[merged.fontFamily]) merged.fontFamily = DEFAULTS.fontFamily;
    if (!["auto", "ko", "en"].includes(merged.langMode)) merged.langMode = DEFAULTS.langMode;
    if (!COLOR_VISION.some((mode) => mode.id === merged.colorVision)) merged.colorVision = DEFAULTS.colorVision;
    for (const key of ["focusRuler", "chunkLines", "focusView", "keepText"]) {
      if (typeof merged[key] !== "boolean") merged[key] = DEFAULTS[key];
    }
    return merged;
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
// and every sentence/chunk element inherit them.
export function applySettings(settings, root = document.documentElement) {
  const body = root.ownerDocument ? root.ownerDocument.body : document.body;
  root.style.setProperty("--reader-font-size", `${settings.fontSize}px`);
  root.style.setProperty("--reader-letter-spacing", `${settings.letterSpacing}em`);
  root.style.setProperty("--reader-word-spacing", `${settings.wordSpacing}em`);
  root.style.setProperty("--reader-line-height", String(settings.lineHeight));
  root.style.setProperty("--reader-line-width", `${settings.lineWidth}rem`);
  root.style.setProperty("--font-read", FONT_STACKS[settings.fontFamily] || FONT_STACKS.legible);
  root.style.setProperty("--first-letter-weight", settings.boldFirst ? "700" : "400");

  body.dataset.tint = settings.tint;
  body.dataset.contrast = settings.contrast;
  body.dataset.boldFirst = String(settings.boldFirst || 0);
  body.dataset.focusView = settings.focusView ? "on" : "off";
  body.dataset.cvd = settings.colorVision || "off";
  body.dataset.ambient = DARK_TINTS.includes(settings.tint) ? "dark" : "light";
  return settings;
}

/* ── the text itself ──────────────────────────────────────────────────────────
   With "keep my text" on, the last pasted text and the sentence the reader was
   on survive a reload, a closed tab and an offline restart. It is stored in
   this browser only, next to the settings, and "Forget text" removes it. */

const DRAFT_KEY = "clearline.draft.v1";

// localStorage holds about five million UTF-16 units per site in most
// browsers. Stay well inside it, so a huge paste can never push the settings
// out or throw half-way through a write.
export const MAX_DRAFT_CHARS = 300000;

function storageOf(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * @returns {{saved: boolean, reason?: "empty"|"too-long"|"unavailable"}}
 */
export function saveDraft(text, index = 0, storage) {
  const store = storageOf(storage);
  if (!store) return { saved: false, reason: "unavailable" };
  const value = String(text ?? "");
  try {
    if (!value.trim()) {
      store.removeItem(DRAFT_KEY);
      return { saved: false, reason: "empty" };
    }
    if (value.length > MAX_DRAFT_CHARS) {
      store.removeItem(DRAFT_KEY); // an older, shorter draft would be misleading
      return { saved: false, reason: "too-long" };
    }
    const position = Number.isInteger(index) && index >= 0 ? index : 0;
    store.setItem(DRAFT_KEY, JSON.stringify({ v: 1, text: value, index: position, at: Date.now() }));
    return { saved: true };
  } catch {
    return { saved: false, reason: "unavailable" };
  }
}

/** @returns {{text: string, index: number, at: number} | null} */
export function loadDraft(storage) {
  const store = storageOf(storage);
  if (!store) return null;
  try {
    const data = JSON.parse(store.getItem(DRAFT_KEY) || "null");
    if (!data || typeof data.text !== "string" || !data.text.trim()) return null;
    const index = Number.isInteger(data.index) && data.index >= 0 ? data.index : 0;
    return { text: data.text.slice(0, MAX_DRAFT_CHARS), index, at: Number(data.at) || 0 };
  } catch {
    return null;
  }
}

export function clearDraft(storage) {
  const store = storageOf(storage);
  try {
    if (store) store.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
