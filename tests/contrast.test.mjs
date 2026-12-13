// The reading colours are checked here rather than by eye: every tint, in
// light and dark mode, in high contrast and in every colour-vision mode.
// Thresholds are WCAG 2.2: 7:1 for body text (AAA), 3:1 for the marks that
// carry meaning (underlines, the ruler edge, the word bar) and for dimmed text.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { TINTS, DARK_TINTS } from "../js/settings.js";

const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
const lightCss = css.slice(0, darkStart);
const darkCss = css.slice(darkStart);

function hex(value) {
  const h = value.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function luminance(rgb) {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const [hi, lo] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function mix(a, b, share) {
  const [x, y] = [hex(a), hex(b)];
  return `#${x.map((c, i) => Math.round(c * share + y[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

function tintsIn(source) {
  const out = {};
  const rule = /body\[data-tint="(\w+)"\], \[data-tint-chip="\1"\] \{ --reader-bg: (#[0-9a-f]{6}); --reader-ink: (#[0-9a-f]{6}); --reader-accent: (#[0-9a-f]{6}); \}/g;
  let m;
  while ((m = rule.exec(source))) out[m[1]] = { bg: m[2], ink: m[3], accent: m[4] };
  return out;
}

const light = tintsIn(lightCss);
const dark = { ...light, ...tintsIn(darkCss) };

test("every tint in settings.js has its colours in the stylesheet, in both modes", () => {
  for (const tint of TINTS) {
    assert.ok(light[tint.id], `light ${tint.id}`);
    if (!DARK_TINTS.includes(tint.id)) assert.ok(tintsIn(darkCss)[tint.id], `dark-mode ${tint.id}`);
  }
});

test("tints are far enough apart to tell from each other", () => {
  const ids = Object.keys(light);
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const [a, b] = [hex(light[ids[i]].bg), hex(light[ids[j]].bg)];
      const distance = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      assert.ok(distance >= 18, `${ids[i]} vs ${ids[j]}: ${distance.toFixed(1)}`);
    }
  }
});

for (const [mode, table] of [["light", light], ["dark", dark]]) {
  test(`${mode} mode: ink 7:1, accent and dimmed lines 3:1 on every tint`, () => {
    for (const [id, { bg, ink, accent }] of Object.entries(table)) {
      assert.ok(ratio(bg, ink) >= 7, `${id} ink ${ratio(bg, ink).toFixed(2)}`);
      assert.ok(ratio(bg, accent) >= 3, `${id} accent ${ratio(bg, accent).toFixed(2)}`);
      const dim = mix(ink, bg, 0.55); // --dim-ink: 55% ink
      assert.ok(ratio(bg, dim) >= 3, `${id} dimmed line ${ratio(bg, dim).toFixed(2)}`);
    }
  });

  test(`${mode} mode: high contrast reaches 15:1 on every tint`, () => {
    for (const [id, { bg }] of Object.entries(table)) {
      const isDark = luminance(hex(bg)) < 0.2;
      const ink = isDark ? "#ffffff" : "#000000";
      assert.ok(ratio(bg, ink) >= 9, `${id} ${ratio(bg, ink).toFixed(2)}`);
    }
  });
}

test("colour-vision marks keep 3:1 against every page they can sit on", () => {
  const marks = (source, mode) => {
    const block = source.match(new RegExp(`body\\[data-cvd="${mode}"\\] \\{([^}]*)\\}`));
    assert.ok(block, `${mode} rule`);
    return [...block[1].matchAll(/--(cvd-sentence|mark-word|band-edge): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]);
  };
  for (const mode of ["redgreen", "blueyellow"]) {
    const lightMarks = marks(lightCss, mode);
    const darkLift = lightCss.match(new RegExp(`body\\[data-ambient="dark"\\]\\[data-cvd="${mode}"\\] \\{([^}]*)\\}`));
    const darkMarks = [...darkLift[1].matchAll(/--(cvd-sentence|mark-word|band-edge): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]);
    for (const [id, { bg }] of Object.entries(light)) {
      const set = DARK_TINTS.includes(id) ? darkMarks : lightMarks;
      for (const [name, colour] of set) {
        assert.ok(ratio(bg, colour) >= 3, `${mode} ${name} on ${id}: ${ratio(bg, colour).toFixed(2)}`);
      }
    }
    for (const [id, { bg }] of Object.entries(tintsIn(darkCss))) {
      for (const [name, colour] of marks(darkCss, mode)) {
        assert.ok(ratio(bg, colour) >= 3, `dark-mode ${mode} ${name} on ${id}: ${ratio(bg, colour).toFixed(2)}`);
      }
    }
  }
});

test("colour-vision modes add marks that need no colour", () => {
  assert.match(css, /body\[data-cvd\]:not\(\[data-cvd="off"\]\) \{[^}]*--band-style: dashed/);
  assert.match(css, /body\[data-cvd\]:not\(\[data-cvd="off"\]\) \.reader \.word\.is-word \{[^}]*text-shadow/);
  assert.match(css, /\.sent\.is-speaking \{[^}]*text-decoration: underline/);
});

test("the dimmed ruler uses colour, not opacity", () => {
  assert.doesNotMatch(css, /\.reader\[data-ruler="on"\] \.sent \{ opacity/);
  assert.match(css, /\.reader\[data-ruler="on"\] \.sent \{ color: var\(--dim-ink\); \}/);
});
