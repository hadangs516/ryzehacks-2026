// Clearline — bootstrap.
//
// Wires the input panel, the reading controls and the reading view together.
// The text engine lives in text.js, the voice in speech.js, and this file only
// decides how they meet the page: rendering, the focus ruler, the keyboard and
// the read-aloud transport.

import {
  DEFAULTS,
  PRESETS,
  TINTS,
  loadSettings,
  saveSettings,
  clearSettings,
  applySettings,
} from "./settings.js";
import { segment, allSentences, wordCount, readingSeconds } from "./text.js";
import { createSpeech, isSpeechSupported } from "./speech.js";

/* ── samples ──────────────────────────────────────────────────────────────── */

const SAMPLE_KO = `[안내] 2학기 수행평가 안내

1. 대상: 1학년 전체
2. 제출 기한: 12월 18일(금) 23:59까지
3. 제출 방법: 온라인 제출 시스템에 PDF로 업로드

수행평가에서 중요한 것은 '무엇을 아는가'만이 아니다. 알고 있는 내용을 읽는 사람이 이해할 수 있도록 정리하는 능력, 이른바 Critical Thinking도 함께 평가한다. 따라서 답안은 결론부터 쓰고, 근거를 문장 단위로 나누어 제시하는 것이 좋다.

평가는 세 영역으로 이루어진다. 개념 이해 40점, 자료 해석 40점, 서술형 20점이다. 서술형 문항은 분량보다 논리의 순서를 본다.`;

const SAMPLE_EN = `Reading is not one skill. It is a set of small conditions that have to line up: enough light, enough contrast, not too much noise, letters far enough apart, lines short enough that the eye can find the next one, and enough time.

For a lot of students, one of those conditions is missing on a screen. A PDF that looks fine to a teacher can be unreadable at 11 p.m. on a phone: black text on white glass, forty characters per line, twenty lines to a paragraph.

Clearline keeps the words exactly as they are and changes only the shape around them. Nothing is rewritten and nothing is summarised, because the point is to read the real text — the exam question, the notice, the chapter — and to keep what it says.

Dr. Kim asked us to compare two versions of the same notice, one printed at 9 pt with 40 characters per line and one set at 16 pt with a warm tint and wider letter spacing, and to write a paragraph about which one was easier to read and why.`;

/* ── state ────────────────────────────────────────────────────────────────── */

let settings = loadSettings();
let sourceText = "";
let isSample = false;
let doc = [];
let sentences = [];
let selectedIndex = 0;
let rulerIndex = -1;
let speakingIndex = -1;
let wordCache = new Map();
let currentWord = null;
let currentChunk = null;
let renderTimer = 0;

const reducedMotion =
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ── elements ─────────────────────────────────────────────────────────────── */

const $ = (id) => document.getElementById(id);

const readerEl = $("reader");
const sourceEl = $("source-text");
const bandEl = document.querySelector(".ruler-band");
const metaEl = $("reader-meta");
const statusEl = $("status");
const progressEl = $("progress");
const progressBar = $("progress-bar");
const speakButton = $("speak");
const stopButton = $("stop");
const prevButton = $("prev-sentence");
const nextButton = $("next-sentence");
const focusViewButton = $("toggle-panels");
const shortcutsDialog = $("shortcuts");
const voiceKoSelect = $("voice-ko");
const voiceEnSelect = $("voice-en");

const outputs = {
  fontSize: $("font-size-out"),
  letterSpacing: $("letter-spacing-out"),
  wordSpacing: $("word-spacing-out"),
  lineHeight: $("line-height-out"),
  lineWidth: $("line-width-out"),
  rate: $("rate-out"),
  pitch: $("pitch-out"),
};

/* ── speech ───────────────────────────────────────────────────────────────── */

const speech = createSpeech();
const supportsSpeech = isSpeechSupported();

/* ── settings ←→ controls ─────────────────────────────────────────────────── */

function syncControls() {
  for (const control of document.querySelectorAll("[data-setting]")) {
    const key = control.dataset.setting;
    const value = settings[key];
    if (control.type === "checkbox") {
      control.checked = control.dataset.kind === "highContrast" ? value === "high" : Boolean(value);
    } else if (control.type === "radio") {
      control.checked = String(value) === control.value;
    } else {
      control.value = value;
    }
  }
  for (const [key, output] of Object.entries(outputs)) {
    if (!output) continue;
    const value = settings[key];
    output.textContent = key === "rate" || key === "pitch" ? Number(value).toFixed(1) : String(value);
  }
  readerEl.dataset.ruler = settings.focusRuler ? "on" : "off";
  readerEl.dataset.chunkLines = settings.chunkLines ? "on" : "off";
  focusViewButton.setAttribute("aria-pressed", settings.focusView ? "true" : "false");
  focusViewButton.textContent = settings.focusView ? "Show controls" : "Focus view";
}

function update(key, value) {
  if (settings[key] === value) return;
  settings = { ...settings, [key]: value };
  applySettings(settings);
  saveSettings(settings);
  syncControls();
  afterChange(key);
  markPresetsCustom();
}

function afterChange(key) {
  switch (key) {
    case "focusRuler":
      placeRuler();
      break;
    case "boldFirst":
      render(sourceText, { preserve: true, sample: isSample });
      break;
    case "chunkLines":
      render(sourceText, { preserve: true, sample: isSample });
      break;
    case "fontSize":
    case "letterSpacing":
    case "wordSpacing":
    case "lineWidth":
    case "fontFamily":
      // The chunk length follows the line width, so re-cut the text — but never
      // while the voice is reading, or it would stop mid-sentence.
      if (settings.chunkLines) {
        clearTimeout(renderTimer);
        renderTimer = setTimeout(() => {
          if (speech.status === "idle") render(sourceText, { preserve: true, sample: isSample });
        }, 280);
      }
      break;
    case "rate":
      speech.setRate(settings.rate);
      break;
    case "pitch":
      speech.setPitch(settings.pitch);
      break;
    case "langMode":
      speech.setLangMode(settings.langMode);
      break;
    case "voiceKo":
      speech.setVoice("ko", settings.voiceKo);
      break;
    case "voiceEn":
      speech.setVoice("en", settings.voiceEn);
      break;
    default:
      break;
  }
}

/* ── reading profiles ─────────────────────────────────────────────────────── */

const presetHost = $("presets");
const presetHint = $("preset-hint");

for (const preset of PRESETS) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip";
  chip.textContent = preset.label;
  chip.dataset.preset = preset.id;
  chip.setAttribute("aria-pressed", "false");
  chip.title = preset.hint;
  chip.addEventListener("click", () => {
    settings = { ...settings, ...preset.settings };
    applySettings(settings);
    saveSettings(settings);
    syncControls();
    render(sourceText, { preserve: true, sample: isSample });
    presetHint.textContent = preset.hint;
    markPresetsCustom(preset.id);
    announce(`${preset.label} profile applied.`);
  });
  presetHost.append(chip);
}

function markPresetsCustom(activeId) {
  for (const chip of presetHost.children) {
    const pressed = Boolean(activeId) && chip.dataset.preset === activeId;
    chip.setAttribute("aria-pressed", pressed ? "true" : "false");
  }
}

// After a reload the sliders may still hold a profile's exact settings; show
// that profile as active instead of pretending nothing is applied.
function matchingPresetId() {
  const match = PRESETS.find((preset) =>
    Object.entries(preset.settings).every(([key, value]) => settings[key] === value)
  );
  return match ? match.id : null;
}

/* ── tint swatches ────────────────────────────────────────────────────────── */

const tintHost = $("tints");
for (const tint of TINTS) {
  const label = document.createElement("label");
  label.className = "swatch";
  label.title = tint.note;

  const input = document.createElement("input");
  input.type = "radio";
  input.name = "tint";
  input.value = tint.id;
  input.dataset.setting = "tint";

  const chip = document.createElement("span");
  chip.className = "swatch__chip";
  chip.dataset.tintChip = tint.id;
  chip.setAttribute("aria-hidden", "true");

  const text = document.createElement("span");
  text.textContent = tint.label;

  label.append(input, chip, text);
  tintHost.append(label);
}

/* ── document rendering ───────────────────────────────────────────────────── */

const LAYOUT_KEYS = ["fontSize", "letterSpacing", "wordSpacing", "lineWidth", "fontFamily"];

// How many characters fit on one reading line. Measured from the reading view's
// real width and type, because "one breath per line" is only true if the chunk
// is not wider than the line: a Hangul syllable is about twice a Latin letter.
function chunkLength() {
  const fallback = Math.max(24, Math.min(64, Math.round(settings.lineWidth * 1.2)));
  const style = getComputedStyle(readerEl);
  const inner =
    readerEl.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
  if (!(inner > 120)) return { en: fallback, ko: Math.max(14, Math.round(fallback * 0.62)) };

  const usable = inner - (settings.chunkLines ? settings.fontSize * 0.95 : 0) - 4;
  const perEm = { en: 0.55, ko: 1.02 };
  const spacing = settings.letterSpacing * settings.fontSize;
  const fit = (lang) => {
    const width = perEm[lang] * settings.fontSize + spacing;
    return Math.max(12, Math.min(70, Math.floor(usable / width)));
  };
  return { en: fit("en"), ko: fit("ko") };
}

function render(raw, { preserve = false, sample = false } = {}) {
  sourceText = String(raw ?? "");
  isSample = sample;
  const keep = preserve ? Math.max(0, selectedIndex) : 0;

  doc = segment(sourceText, { maxCharsPerChunk: chunkLength() });
  sentences = allSentences(doc);
  speech.load(sentences);

  wordCache = new Map();
  clearWordHighlight();
  clearSpeaking();

  const fragment = document.createDocumentFragment();

  if (!sentences.length) {
    const empty = document.createElement("p");
    empty.className = "reader__empty";
    empty.textContent = "Paste text on the left and press Read it, or load one of the samples.";
    fragment.append(empty);
  } else {
    for (const paragraph of doc) {
      const p = document.createElement("p");
      p.className = "para";
      for (const sentence of paragraph.sentences) {
        // Sentences are trimmed when split, so the space that separated them in
        // the source has to be put back between the spans.
        if (p.childNodes.length) p.append(document.createTextNode(" "));
        p.append(buildSentence(sentence));
      }
      fragment.append(p);
    }
  }

  readerEl.replaceChildren(bandEl, fragment);
  updateMeta();

  selectedIndex = sentences.length ? Math.min(keep, sentences.length - 1) : 0;
  rulerIndex = -1;
  setRuler(sentences.length ? selectedIndex : -1);
  if (sentences.length) speech.setIndex(selectedIndex);

  updateTransport();
}

function buildSentence(sentence) {
  const span = document.createElement("span");
  span.className = "sent";
  span.id = `s-${sentence.index}`;
  span.dataset.i = String(sentence.index);
  span.lang = sentence.lang === "ko" ? "ko" : "en";

  const words = [];
  for (const chunk of sentence.chunks) {
    const chunkEl = document.createElement("span");
    chunkEl.className = "chunk";
    chunkEl.dataset.c = String(chunk.start);
    appendWords(chunkEl, sentence, chunk.start, chunk.end, words);
    span.append(chunkEl);
  }
  wordCache.set(sentence.index, words);
  return span;
}

const WORD_PATTERN = /\s+|\S+/g;

function appendWords(container, sentence, start, end, words) {
  const slice = sentence.text.slice(start, end);
  WORD_PATTERN.lastIndex = 0;
  let match;
  while ((match = WORD_PATTERN.exec(slice))) {
    const value = match[0];
    if (!value) continue;
    if (/^\s+$/.test(value)) {
      container.append(document.createTextNode(value));
      continue;
    }
    const wordEl = document.createElement("span");
    wordEl.className = "word";
    const offset = start + match.index;
    wordEl.dataset.o = String(offset);
    paintWord(wordEl, value, sentence.lang);
    container.append(wordEl);
    words.push({ o: offset, el: wordEl });
  }
}

// "Bold first letters" — the effect dyslexic and reluctant readers often
// report helps them start a word: bold the first syllable (Korean) or the first
// one or two letters (English), leaving the rest of the word intact.
function paintWord(el, value, lang) {
  const strength = Number(settings.boldFirst) || 0;
  const chars = Array.from(value);
  if (!strength || chars.length < 2) {
    el.textContent = value;
    return;
  }
  const want = lang === "ko" ? 1 : strength === 1 ? 1 : 2;
  const take = Math.min(want, chars.length - 1);
  const bold = document.createElement("b");
  bold.className = "bl";
  bold.textContent = chars.slice(0, take).join("");
  el.append(bold, document.createTextNode(chars.slice(take).join("")));
}

function updateMeta() {
  if (!sentences.length) {
    metaEl.textContent = "No text yet — paste something on the left.";
    return;
  }
  const words = wordCount(sourceText);
  const seconds = readingSeconds(sourceText, 1);
  const minutes = seconds < 60 ? `${Math.max(5, Math.round(seconds / 5) * 5)} sec` : `${Math.round(seconds / 60)} min`;
  const note = isSample ? " · sample passage" : "";
  metaEl.textContent = `${sentences.length} sentences · ${words} words · about ${minutes} to read${note}`;
}

/* ── focus ruler ──────────────────────────────────────────────────────────── */

function sentenceEl(index) {
  return readerEl.querySelector(`#s-${index}`);
}

function setRuler(index) {
  const previous = rulerIndex >= 0 ? sentenceEl(rulerIndex) : null;
  if (previous) previous.classList.remove("is-ruler");

  rulerIndex = index;
  const el = index >= 0 ? sentenceEl(index) : null;
  if (el) el.classList.add("is-ruler");
  placeRuler();
}

function placeRuler() {
  const el = rulerIndex >= 0 ? sentenceEl(rulerIndex) : null;
  if (!el || !settings.focusRuler) {
    bandEl.style.height = "0px";
    return;
  }
  const box = readerEl.getBoundingClientRect();
  const rects = el.getClientRects();
  if (!rects.length) {
    bandEl.style.height = "0px";
    return;
  }
  let top = Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
  }
  bandEl.style.top = `${top - box.top + readerEl.scrollTop - readerEl.clientTop}px`;
  bandEl.style.height = `${bottom - top}px`;
}

let rulerFrame = 0;
readerEl.addEventListener(
  "scroll",
  () => {
    if (rulerFrame) return;
    rulerFrame = requestAnimationFrame(() => {
      rulerFrame = 0;
      placeRuler();
    });
  },
  { passive: true }
);
window.addEventListener("resize", placeRuler);

// Hover a sentence to move the ruler. Pointer moves are throttled to one frame.
let pointerFrame = 0;
readerEl.addEventListener("pointermove", (event) => {
  if (!settings.focusRuler || pointerFrame) return;
  // While the voice is running the ruler follows the voice, not the mouse.
  if (speech.status === "speaking") return;
  const target = event.target instanceof Element ? event.target.closest(".sent") : null;
  if (!target) return;
  const index = Number(target.dataset.i);
  if (index === rulerIndex) return;
  pointerFrame = requestAnimationFrame(() => {
    pointerFrame = 0;
    if (settings.focusRuler) setRuler(index);
  });
});

/* ── read-aloud wiring ────────────────────────────────────────────────────── */

function setSpeaking(index) {
  if (index === speakingIndex) return;
  if (speakingIndex >= 0) {
    const previous = sentenceEl(speakingIndex);
    if (previous) previous.classList.remove("is-speaking");
  }
  speakingIndex = index;
  if (index >= 0) {
    const el = sentenceEl(index);
    if (el) el.classList.add("is-speaking");
  }
  clearWordHighlight();
}

function clearSpeaking() {
  setSpeaking(-1);
}

function clearWordHighlight() {
  if (currentWord) currentWord.classList.remove("is-word");
  if (currentChunk) currentChunk.classList.remove("is-chunk");
  currentWord = null;
  currentChunk = null;
}

function highlightWord(sentenceIndex, charIndex) {
  const words = wordCache.get(sentenceIndex);
  if (!words || !words.length) return;
  let found = null;
  let low = 0;
  let high = words.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (words[mid].o <= charIndex) {
      found = words[mid];
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (!found || found.el === currentWord) return;
  if (currentWord) currentWord.classList.remove("is-word");
  if (currentChunk) currentChunk.classList.remove("is-chunk");
  currentWord = found.el;
  currentChunk = currentWord.parentElement;
  currentWord.classList.add("is-word");
  if (currentChunk) currentChunk.classList.add("is-chunk");
}

function autoScroll(index) {
  const el = sentenceEl(index);
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const readerRect = readerEl.getBoundingClientRect();
  const margin = 88;
  const top = Math.max(readerRect.top, 0) + margin;
  const bottom = Math.min(readerRect.bottom, window.innerHeight) - margin;
  if (rect.top >= top && rect.bottom <= bottom) return;
  // A sentence taller than the visible area is scrolled to its start, so the
  // reader hears from the beginning of what is on screen.
  const tall = rect.height > bottom - top;
  el.scrollIntoView({ block: tall ? "start" : "center", behavior: reducedMotion ? "auto" : "smooth" });
}

function updateProgress(index) {
  const total = sentences.length || 1;
  const percent = index < 0 ? 0 : Math.round(((index + 1) / total) * 100);
  progressBar.style.width = `${percent}%`;
  progressEl.setAttribute("aria-valuenow", String(percent));
}

function updateTransport() {
  const hasText = sentences.length > 0 && supportsSpeech;
  speakButton.disabled = !hasText;
  prevButton.disabled = !sentences.length;
  nextButton.disabled = !sentences.length;
  stopButton.disabled = !hasText || speech.status === "idle";

  if (!supportsSpeech) {
    speakButton.textContent = "Read aloud unavailable";
    updateProgress(-1);
    return;
  }

  const speaking = speech.status === "speaking";
  const paused = speech.status === "paused";
  speakButton.textContent = speaking ? "Pause" : paused ? "Resume" : "Read aloud";
  speakButton.setAttribute("aria-pressed", speaking || paused ? "true" : "false");
  updateProgress(speech.status === "idle" ? -1 : speech.index);
}

function announce(message) {
  statusEl.textContent = "";
  // A second tick so repeated identical messages are still announced.
  setTimeout(() => {
    statusEl.textContent = message;
  }, 30);
}

speech.on("sentence", (index) => {
  if (index >= 0) {
    setRuler(index);
    selectedIndex = index;
    autoScroll(index);
    setSpeaking(speech.status === "idle" ? -1 : index);
  } else {
    setSpeaking(-1);
  }
  updateTransport();
});

speech.on("status", () => {
  updateTransport();
});

speech.on("word", (index, charIndex) => {
  highlightWord(index, charIndex);
});

speech.on("finish", () => {
  announce("Finished reading. Press space to read again.");
  updateTransport();
});

/* transport buttons */

speakButton.addEventListener("click", () => {
  if (!sentences.length) return;
  if (speech.status === "idle" && selectedIndex !== speech.index) speech.setIndex(selectedIndex);
  speech.toggle();
  announce(speech.status === "paused" ? "Paused." : "Reading aloud.");
});

stopButton.addEventListener("click", () => {
  speech.stop();
  announce("Stopped.");
});

nextButton.addEventListener("click", () => {
  speech.next();
  announce(`Sentence ${Math.max(1, speech.index + 1)} of ${sentences.length}.`);
});

prevButton.addEventListener("click", () => {
  speech.previous();
  announce(`Sentence ${Math.max(1, speech.index + 1)} of ${sentences.length}.`);
});

/* click a sentence to put the reader there */
readerEl.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest(".sent") : null;
  if (!target) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) return;
  const index = Number(target.dataset.i);
  selectedIndex = index;
  speech.jump(index);
  if (speech.status === "idle") setRuler(index);
});

/* ── voices ───────────────────────────────────────────────────────────────── */

function fillVoiceSelect(select, lang) {
  if (!select) return;
  const previous = select.value;
  const voices = (window.speechSynthesis?.getVoices?.() || []).filter((voice) =>
    String(voice.lang || "").toLowerCase().startsWith(lang)
  );
  select.replaceChildren();
  const auto = document.createElement("option");
  auto.value = "";
  auto.textContent = voices.length
    ? `Automatic (${voices[0].name})`
    : `Automatic (no ${lang === "ko" ? "Korean" : "English"} voice found)`;
  select.append(auto);
  for (const voice of voices) {
    const option = document.createElement("option");
    option.value = voice.voiceURI;
    option.textContent = `${voice.name} · ${voice.lang}`;
    select.append(option);
  }
  select.value = voices.some((v) => v.voiceURI === previous) ? previous : "";
}

function refreshVoices() {
  if (!supportsSpeech) {
    $("speech-note").textContent =
      "This browser has no speech synthesis. Everything else still works — the reading aids do not need it.";
    return;
  }
  fillVoiceSelect(voiceKoSelect, "ko");
  fillVoiceSelect(voiceEnSelect, "en");
}

/* ── reading controls ─────────────────────────────────────────────────────── */

document.addEventListener("input", (event) => {
  const control = event.target instanceof Element ? event.target.closest("[data-setting]") : null;
  if (!control) return;
  const key = control.dataset.setting;
  let value;

  if (control.type === "checkbox") {
    value = control.dataset.kind === "highContrast" ? (control.checked ? "high" : "default") : control.checked;
  } else if (control.type === "range") {
    value = Number(control.value);
  } else if (control.type === "radio") {
    // Tint and other radios carry words, not numbers; only the ones marked as
    // numeric are coerced, or every swatch would write NaN into the setting.
    value = control.dataset.valueType === "number" ? Number(control.value) : control.value;
  } else {
    value = control.value;
  }
  update(key, value);
});

document.querySelectorAll("[data-setting]").forEach((control) => {
  if (control.tagName === "SELECT") {
    control.addEventListener("change", () => {
      update(control.dataset.setting, control.value);
    });
  }
});

$("reset-settings").addEventListener("click", () => {
  settings = { ...DEFAULTS };
  clearSettings();
  applySettings(settings);
  syncControls();
  render(sourceText, { preserve: true, sample: isSample });
  markPresetsCustom();
  presetHint.textContent = "One tap sets the whole reading view. Fine-tune anything below.";
  announce("Controls reset.");
});

focusViewButton.addEventListener("click", () => {
  update("focusView", !settings.focusView);
  placeRuler();
});

$("open-shortcuts").addEventListener("click", () => {
  if (typeof shortcutsDialog.showModal === "function") shortcutsDialog.showModal();
  else shortcutsDialog.setAttribute("open", "");
});

/* ── input ────────────────────────────────────────────────────────────────── */

$("load-sample-ko").addEventListener("click", () => {
  sourceEl.value = SAMPLE_KO;
  render(SAMPLE_KO, { sample: true });
  announce("Korean sample loaded.");
});

$("load-sample-en").addEventListener("click", () => {
  sourceEl.value = SAMPLE_EN;
  render(SAMPLE_EN, { sample: true });
  announce("English sample loaded.");
});

$("render-text").addEventListener("click", () => {
  render(sourceEl.value);
  readerEl.focus({ preventScroll: true });
  if (window.matchMedia("(max-width: 61.99rem)").matches) {
    readerEl.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
  }
  announce(sentences.length ? `Rendered ${sentences.length} sentences.` : "No text to read yet.");
});

const fileInput = $("file-input");

async function readTextFile(file) {
  const buffer = await file.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buffer);
  // Korean .txt files pasted out of older Windows tools are often EUC-KR.
  if (text.includes("\uFFFD")) {
    try {
      const alt = new TextDecoder("euc-kr").decode(buffer);
      if (!alt.includes("\uFFFD")) text = alt;
    } catch {
      /* the browser does not know euc-kr; keep the UTF-8 attempt */
    }
  }
  return text;
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  try {
    const text = await readTextFile(file);
    sourceEl.value = text;
    render(text);
    announce(`${file.name} loaded.`);
  } catch {
    announce("That file could not be read.");
  }
});

for (const type of ["dragenter", "dragover"]) {
  document.addEventListener(type, (event) => {
    if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes("Files")) return;
    event.preventDefault();
    sourceEl.dataset.dragging = "on";
  });
}
for (const type of ["dragleave", "drop"]) {
  document.addEventListener(type, () => {
    delete sourceEl.dataset.dragging;
  });
}
document.addEventListener("drop", async (event) => {
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  if (!file) return;
  event.preventDefault();
  try {
    const text = await readTextFile(file);
    sourceEl.value = text;
    render(text);
    announce(`${file.name} loaded.`);
  } catch {
    announce("That file could not be read.");
  }
});

/* ── keyboard ─────────────────────────────────────────────────────────────── */

const TYPING = "input, textarea, select, [contenteditable='true']";

document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target instanceof Element ? event.target : document.body;
  if (target.closest(TYPING)) return;

  const onButton = target.closest("button, summary, a, label");
  const key = event.key;

  if (key === "?" || (key === "/" && event.shiftKey)) {
    event.preventDefault();
    if (typeof shortcutsDialog.showModal === "function") shortcutsDialog.showModal();
    return;
  }

  if (key === "Escape") {
    if (speech.status !== "idle") {
      event.preventDefault();
      speech.stop();
      announce("Stopped.");
    }
    return;
  }

  if (!sentences.length) return;

  switch (key) {
    case " ":
      if (onButton) return; // let a focused button do its own thing
      event.preventDefault();
      speech.toggle();
      announce(speech.status === "paused" ? "Paused." : "Reading aloud.");
      return;
    case "ArrowRight":
      event.preventDefault();
      speech.next();
      return;
    case "ArrowLeft":
      event.preventDefault();
      speech.previous();
      return;
    case "ArrowDown":
      event.preventDefault();
      moveRuler(1);
      return;
    case "ArrowUp":
      event.preventDefault();
      moveRuler(-1);
      return;
    case "Enter":
      if (onButton) return;
      event.preventDefault();
      speech.setIndex(rulerIndex >= 0 ? rulerIndex : selectedIndex);
      speech.play();
      announce("Reading aloud.");
      return;
    case "+":
    case "=":
      event.preventDefault();
      update("fontSize", Math.min(40, settings.fontSize + 2));
      announce(`Text size ${settings.fontSize}.`);
      return;
    case "-":
    case "_":
      event.preventDefault();
      update("fontSize", Math.max(14, settings.fontSize - 2));
      announce(`Text size ${settings.fontSize}.`);
      return;
    case "t":
    case "T": {
      event.preventDefault();
      const ids = TINTS.map((tint) => tint.id);
      const next = ids[(ids.indexOf(settings.tint) + 1) % ids.length];
      update("tint", next);
      announce(`Tint ${next}.`);
      return;
    }
    case "f":
    case "F":
      event.preventDefault();
      update("focusRuler", !settings.focusRuler);
      announce(settings.focusRuler ? "Focus ruler on." : "Focus ruler off.");
      return;
    case "b":
    case "B":
      event.preventDefault();
      update("boldFirst", (Number(settings.boldFirst) + 1) % 3);
      announce(`Bold first letters ${["off", "light", "strong"][Number(settings.boldFirst)]}.`);
      return;
    case "c":
    case "C":
      event.preventDefault();
      update("chunkLines", !settings.chunkLines);
      announce(settings.chunkLines ? "Chunk lines on." : "Chunk lines off.");
      return;
    default:
      return;
  }
});

function moveRuler(step) {
  const total = sentences.length;
  if (!total) return;
  const from = rulerIndex >= 0 ? rulerIndex : selectedIndex;
  const next = Math.max(0, Math.min(total - 1, from + step));
  selectedIndex = next;
  setRuler(next);
  speech.setIndex(next);
  sentenceEl(next)?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
}

/* ── boot ─────────────────────────────────────────────────────────────────── */

function init() {
  applySettings(settings);
  syncControls();
  refreshVoices();
  markPresetsCustom(matchingPresetId());

  speech.setRate(settings.rate);
  speech.setPitch(settings.pitch);
  speech.setLangMode(settings.langMode);
  speech.setVoice("ko", settings.voiceKo);
  speech.setVoice("en", settings.voiceEn);

  if (!supportsSpeech) {
    speakButton.disabled = true;
    speakButton.textContent = "Read aloud unavailable";
  }

  if (window.speechSynthesis) {
    window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
    window.speechSynthesis.onvoiceschanged = refreshVoices;
    // Chrome fills the voice list asynchronously; ask again shortly.
    setTimeout(refreshVoices, 600);
  }

  updateTransport();

  if (sourceText) {
    render(sourceText, { sample: isSample });
  } else {
    // A first visit should show what the app does, not an empty box.
    sourceEl.value = SAMPLE_EN;
    render(SAMPLE_EN, { sample: true });
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Offline install is a bonus; the app works without it.
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
