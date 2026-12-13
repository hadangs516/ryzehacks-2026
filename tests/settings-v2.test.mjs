// Colour-vision modes, dark tints, reading-profile cards and the kept text
// (the part of "offline restart" that lives in localStorage).

import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULTS,
  TINTS,
  DARK_TINTS,
  COLOR_VISION,
  PRESETS,
  loadSettings,
  applySettings,
  saveDraft,
  loadDraft,
  clearDraft,
  MAX_DRAFT_CHARS,
} from "../js/settings.js";

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function withStored(stored) {
  globalThis.localStorage = {
    getItem: () => JSON.stringify(stored),
    setItem: () => {},
    removeItem: () => {},
  };
  return loadSettings();
}

function applied(settings) {
  const root = { style: { setProperty() {} }, ownerDocument: { body: { dataset: {} } } };
  applySettings(settings, root);
  return root.ownerDocument.body.dataset;
}

test("colour-vision mode and keep-text are validated like every other setting", () => {
  assert.equal(withStored({ colorVision: "redgreen" }).colorVision, "redgreen");
  assert.equal(withStored({ colorVision: "infrared" }).colorVision, DEFAULTS.colorVision);
  assert.equal(withStored({ keepText: "yes" }).keepText, DEFAULTS.keepText);
  assert.equal(withStored({ keepText: false }).keepText, false);
  assert.deepEqual(
    COLOR_VISION.map((mode) => mode.id),
    ["off", "redgreen", "blueyellow", "mono"]
  );
});

test("applySettings marks the colour-vision mode and whether the page is dark", () => {
  assert.equal(applied({ ...DEFAULTS, colorVision: "mono" }).cvd, "mono");
  assert.equal(applied({ ...DEFAULTS }).cvd, "off");
  for (const tint of TINTS) {
    const ambient = applied({ ...DEFAULTS, tint: tint.id }).ambient;
    assert.equal(ambient, DARK_TINTS.includes(tint.id) ? "dark" : "light", tint.id);
  }
});

test("there are eight tints, two of them dark, and every one has a note", () => {
  assert.equal(TINTS.length, 8);
  assert.deepEqual(DARK_TINTS, ["dusk", "slate"]);
  assert.ok(TINTS.every((tint) => tint.note && tint.label));
});

test("the five reading profiles are different from each other and carry a short summary", () => {
  assert.equal(PRESETS.length, 5);
  const looks = new Set(PRESETS.map((preset) => JSON.stringify(preset.settings)));
  assert.equal(looks.size, 5);
  const tints = new Set(PRESETS.map((preset) => preset.settings.tint));
  assert.equal(tints.size, 5, "no two profiles share a page colour");
  for (const preset of PRESETS) {
    assert.ok(preset.short && preset.short.length <= 32, `${preset.id} summary`);
    assert.ok(TINTS.some((tint) => tint.id === preset.settings.tint), `${preset.id} tint exists`);
  }
  const light = PRESETS.find((preset) => preset.id === "light");
  assert.notEqual(light.settings.tint, "none", "the light-sensitivity profile never uses pure white");
});

/* ── the kept text ───────────────────────────────────────────────────────── */

test("a kept text comes back with the sentence the reader was on", () => {
  const storage = memoryStorage();
  assert.deepEqual(saveDraft("첫 문장. Second one.", 1, storage), { saved: true });
  const draft = loadDraft(storage);
  assert.equal(draft.text, "첫 문장. Second one.");
  assert.equal(draft.index, 1);
  clearDraft(storage);
  assert.equal(loadDraft(storage), null);
});

test("an empty text is not kept, and clears an older one", () => {
  const storage = memoryStorage();
  saveDraft("Something to read.", 0, storage);
  assert.deepEqual(saveDraft(" \n　 ", 0, storage), { saved: false, reason: "empty" });
  assert.equal(loadDraft(storage), null);
});

test("a text too long for the browser's storage is refused, not half-written", () => {
  const storage = memoryStorage();
  saveDraft("an older, shorter text", 0, storage);
  const result = saveDraft("x".repeat(MAX_DRAFT_CHARS + 1), 0, storage);
  assert.deepEqual(result, { saved: false, reason: "too-long" });
  assert.equal(loadDraft(storage), null, "the older text is not passed off as the current one");
  assert.deepEqual(saveDraft("y".repeat(MAX_DRAFT_CHARS), 0, storage), { saved: true });
});

test("full or blocked storage never throws", () => {
  const full = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
    removeItem: () => {},
  };
  assert.deepEqual(saveDraft("text", 0, full), { saved: false, reason: "unavailable" });
  const blocked = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    removeItem: () => {
      throw new Error("SecurityError");
    },
  };
  assert.equal(loadDraft(blocked), null);
  assert.doesNotThrow(() => clearDraft(blocked));
});

test("a damaged saved text is ignored", () => {
  const storage = memoryStorage();
  for (const bad of ["{not json", "null", '{"text": 42}', '{"text": "  "}']) {
    storage.setItem("clearline.draft.v1", bad);
    assert.equal(loadDraft(storage), null, bad);
  }
  storage.setItem("clearline.draft.v1", JSON.stringify({ text: "ok.", index: -4 }));
  assert.equal(loadDraft(storage).index, 0, "a bad position falls back to the start");
});
