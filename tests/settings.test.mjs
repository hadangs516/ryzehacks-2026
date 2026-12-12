import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULTS, TINTS, loadSettings, applySettings } from "../js/settings.js";

function withStored(stored) {
  globalThis.localStorage = {
    getItem: () => JSON.stringify(stored),
    setItem: () => {},
    removeItem: () => {},
  };
  return loadSettings();
}

test("a stored tint that is no longer a tint falls back to the default", () => {
  // An early build could write NaN, which JSON turns into null.
  assert.equal(withStored({ ...DEFAULTS, tint: NaN }).tint, DEFAULTS.tint);
  assert.equal(withStored({ ...DEFAULTS, tint: "neon" }).tint, DEFAULTS.tint);
  for (const tint of TINTS) {
    assert.equal(withStored({ ...DEFAULTS, tint: tint.id }).tint, tint.id);
  }
});

test("out-of-range and off-list values are dropped, good ones kept", () => {
  const clean = withStored({
    ...DEFAULTS,
    fontSize: "huge",
    boldFirst: 9,
    contrast: "neon",
    fontFamily: "comic",
    lineHeight: 2.2,
  });
  assert.equal(clean.fontSize, DEFAULTS.fontSize);
  assert.equal(clean.boldFirst, DEFAULTS.boldFirst);
  assert.equal(clean.contrast, DEFAULTS.contrast);
  assert.equal(clean.fontFamily, DEFAULTS.fontFamily);
  assert.equal(clean.lineHeight, 2.2);
});

test("unreadable storage gives the defaults", () => {
  globalThis.localStorage = {
    getItem: () => {
      throw new Error("private mode");
    },
  };
  assert.deepEqual(loadSettings(), DEFAULTS);
});

test("applySettings writes the reading variables and the body data attributes", () => {
  const props = new Map();
  const root = {
    style: { setProperty: (name, value) => props.set(name, value) },
    ownerDocument: { body: { dataset: {} } },
  };
  const settings = { ...DEFAULTS, tint: "mint", contrast: "high", boldFirst: 2, focusView: true };
  applySettings(settings, root);
  assert.equal(props.get("--reader-font-size"), `${DEFAULTS.fontSize}px`);
  assert.equal(props.get("--reader-word-spacing"), `${DEFAULTS.wordSpacing}em`);
  assert.equal(root.ownerDocument.body.dataset.tint, "mint");
  assert.equal(root.ownerDocument.body.dataset.contrast, "high");
  assert.equal(root.ownerDocument.body.dataset.boldFirst, "2");
  assert.equal(root.ownerDocument.body.dataset.focusView, "on");
});
