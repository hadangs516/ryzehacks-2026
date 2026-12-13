import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLES, sampleById } from "../js/samples.js";
import { segment, allSentences, toParagraphs } from "../js/text.js";

const HANGUL = /[가-힣]/;
const LATIN = /[A-Za-z]{3}/;

test("the three demo passages are about 600 characters and mix Korean and English", () => {
  const demos = SAMPLES.filter((sample) => sample.demo);
  assert.equal(demos.length, 3);
  for (const sample of demos) {
    const length = Array.from(sample.text).length;
    assert.ok(length >= 520 && length <= 680, `${sample.id}: ${length} characters`);
    assert.ok(HANGUL.test(sample.text) && LATIN.test(sample.text), `${sample.id} mixes both`);
    const sentences = allSentences(segment(sample.text));
    assert.ok(sentences.some((s) => s.lang === "ko") && sentences.some((s) => s.lang === "en") ||
      sentences.some((s) => s.runs.length > 1), `${sample.id} has mixed sentences`);
  }
});

test("the PDF notice demo is repaired into whole paragraphs", () => {
  const notice = sampleById("notice").text;
  assert.ok(notice.includes("- 1 -"), "the raw text still has its page footer");
  const paragraphs = toParagraphs(notice);
  assert.ok(paragraphs.every((p) => !p.includes("- 1 -")));
  assert.ok(paragraphs.some((p) => p.includes("영어 공인 성적(TOEFL")), "wrapped list item joined");
  assert.ok(paragraphs.some((p) => p.includes("반드시 참여해야 하며, 불참하면")), "wrapped prose joined");
});

test("every sample id is unique and every sample has text", () => {
  const ids = SAMPLES.map((sample) => sample.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(SAMPLES.every((sample) => sample.text.trim() && sample.label));
  assert.equal(sampleById("nope"), null);
});
