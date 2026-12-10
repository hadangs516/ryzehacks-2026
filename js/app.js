// Clearline — bootstrap.
// Scaffold: wires the reading controls to persisted settings and renders pasted
// text as paragraphs. Read-aloud and chunking are the next build step (js/text.js,
// js/speech.js).

import { DEFAULTS, loadSettings, saveSettings, clearSettings, applySettings } from "./settings.js";
import { toParagraphs } from "./text.js";

const READER_ID = "reader";

const SAMPLE = `Reading is not one skill. It is a set of small conditions that have to line up: enough light, enough contrast, not too much noise, letters far enough apart, lines short enough that the eye can find the next one, and enough time.

For a lot of students, one of those conditions is missing on a screen. A PDF that looks fine to a teacher can be unreadable at 11 p.m. on a phone: black text on white glass, forty characters per line, twenty lines to a paragraph.

Clearline keeps the words exactly as they are and changes only the shape around them. Nothing is rewritten and nothing is summarised, because the point is to read the real text - the exam question, the notice, the chapter - and to keep what it says.`;

function init() {
  const readerEl = document.getElementById(READER_ID);
  const sourceEl = document.getElementById("source-text");
  const controls = [...document.querySelectorAll("[data-setting]")];
  const outputs = {
    fontSize: document.getElementById("font-size-out"),
    letterSpacing: document.getElementById("letter-spacing-out"),
    wordSpacing: document.getElementById("word-spacing-out"),
    lineHeight: document.getElementById("line-height-out"),
    lineWidth: document.getElementById("line-width-out"),
  };

  let settings = loadSettings();
  applySettings(settings);
  syncControls();

  function syncControls() {
    for (const control of controls) {
      const key = control.dataset.setting;
      if (control.type === "checkbox") {
        control.checked = Boolean(settings[key]);
      } else {
        control.value = settings[key];
      }
    }
    for (const [key, output] of Object.entries(outputs)) {
      if (output) output.textContent = String(settings[key]);
    }
    readerEl.dataset.focusRuler = settings.focusRuler ? "on" : "off";
  }

  function update(key, value) {
    settings = { ...settings, [key]: value };
    applySettings(settings);
    saveSettings(settings);
    syncControls();
  }

  for (const control of controls) {
    control.addEventListener("input", () => {
      const key = control.dataset.setting;
      if (control.type === "checkbox") {
        update(key, control.checked);
      } else if (key === "tint") {
        update(key, control.value);
      } else {
        update(key, Number(control.value));
      }
    });
  }

  document.getElementById("reset-settings").addEventListener("click", () => {
    settings = { ...DEFAULTS };
    clearSettings();
    applySettings(settings);
    syncControls();
  });

  document.getElementById("load-sample").addEventListener("click", () => {
    sourceEl.value = SAMPLE;
    render(SAMPLE);
  });

  document.getElementById("render-text").addEventListener("click", () => {
    render(sourceEl.value);
  });

  function render(raw) {
    const paragraphs = toParagraphs(raw);
    readerEl.replaceChildren();

    if (!paragraphs.length) {
      const empty = document.createElement("p");
      empty.className = "reader__empty";
      empty.textContent = "Paste text on the left and press Read it.";
      readerEl.append(empty);
      return;
    }

    for (const paragraph of paragraphs) {
      const p = document.createElement("p");
      p.textContent = paragraph;
      readerEl.append(p);
    }
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Offline install is a bonus; the app works without it.
    });
  }

  // Read-aloud is not wired yet; keep the button honest about it.
  const speakButton = document.getElementById("speak");
  const speechSupported = "speechSynthesis" in window;
  if (!speechSupported) {
    document.getElementById("speak-note").textContent =
      "This browser has no speech synthesis. Everything else still works.";
  }
  speakButton.disabled = true;
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
