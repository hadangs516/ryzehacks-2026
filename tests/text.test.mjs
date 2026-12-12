import test from "node:test";
import assert from "node:assert/strict";

import {
  normalize,
  toParagraphs,
  toSentences,
  toChunks,
  detectLang,
  segment,
  allSentences,
  wordCount,
  readingSeconds,
} from "../js/text.js";

/* ── paragraphs ───────────────────────────────────────────────────────────── */

test("blank lines separate paragraphs and are not kept", () => {
  const out = toParagraphs("First paragraph.\n\nSecond paragraph.\n\n\nThird.");
  assert.deepEqual(out, ["First paragraph.", "Second paragraph.", "Third."]);
});

test("hard-wrapped lines inside a paragraph are joined again", () => {
  const wrapped =
    "Reading is not one skill. It is a set of small conditions that have to line up: enough light,\nenough contrast, not too much noise, and enough time.\n\nNext paragraph.";
  const out = toParagraphs(wrapped);
  assert.equal(out.length, 2);
  assert.ok(out[0].includes("enough light, enough contrast"));
  assert.ok(!out[0].includes("\n"));
});

test("list markers each start their own paragraph", () => {
  const out = toParagraphs("1. 대상: 1학년 전체\n2. 기한: 12월 18일\n3. 방법: 온라인 업로드");
  assert.equal(out.length, 3);
  assert.equal(out[2], "3. 방법: 온라인 업로드");
});

test("short lines without punctuation stay separate", () => {
  const out = toParagraphs("김철수\n이영희");
  assert.deepEqual(out, ["김철수", "이영희"]);
});

test("a hyphenated line break is repaired", () => {
  const out = toParagraphs(
    "Some long reading words are hyphen-\nated by the layout engine when the column is narrow."
  );
  assert.deepEqual(out, [
    "Some long reading words are hyphenated by the layout engine when the column is narrow.",
  ]);
});

test("windows line endings, tabs and non-breaking spaces are normalised", () => {
  assert.equal(normalize("a\r\nb\tc\u00A0d"), "a\nb c d");
});

/* ── sentences ────────────────────────────────────────────────────────────── */

test("English sentences split on full stops", () => {
  assert.deepEqual(toSentences("One thing. Two things! Three things?"), [
    "One thing.",
    "Two things!",
    "Three things?",
  ]);
});

test("abbreviations do not end a sentence", () => {
  assert.deepEqual(toSentences("Dr. Kim arrived at 9 a.m. and sat down. Nobody moved."), [
    "Dr. Kim arrived at 9 a.m. and sat down.",
    "Nobody moved.",
  ]);
});

test("decimals do not split", () => {
  assert.deepEqual(toSentences("Pi is 3.14 exactly. That is all."), [
    "Pi is 3.14 exactly.",
    "That is all.",
  ]);
});

test("a closing quote stays with its sentence", () => {
  const out = toSentences('He said "go." Then he left.');
  assert.deepEqual(out, ['He said "go."', "Then he left."]);
});

test("Korean sentences split on the period and question mark", () => {
  assert.deepEqual(toSentences("먹었다. 그리고 잤다. 왜?"), ["먹었다.", "그리고 잤다.", "왜?"]);
});

test("a numbering marker at the start of a paragraph is not a sentence", () => {
  assert.deepEqual(toSentences("1. 대상: 1학년 전체"), ["1. 대상: 1학년 전체"]);
});

test("e.g. and i.e. do not end a sentence", () => {
  assert.equal(toSentences("Use a legible font, e.g. Verdana, and read slowly.").length, 1);
});

test("text without final punctuation still yields a sentence", () => {
  assert.deepEqual(toSentences("no full stop here"), ["no full stop here"]);
});

test("ellipsis ends a sentence", () => {
  assert.deepEqual(toSentences("Wait… Then go."), ["Wait…", "Then go."]);
});

/* ── chunks ───────────────────────────────────────────────────────────────── */

const LONG_EN =
  "A PDF that looks fine to a teacher can be unreadable at eleven at night on a phone, because black text on white glass with forty characters per line is a different document entirely.";

test("chunks rejoin into exactly the original sentence", () => {
  const chunks = toChunks(LONG_EN, 40);
  assert.equal(chunks.map((chunk) => chunk.text).join(""), LONG_EN);
  assert.ok(chunks.length > 1);
});

test("chunks respect the soft maximum length", () => {
  for (const chunk of toChunks(LONG_EN, 40)) {
    assert.ok(chunk.text.length <= 72, `chunk too long: "${chunk.text}"`);
  }
});

test("chunks break after clause punctuation", () => {
  const chunks = toChunks(
    "개념 이해 40점, 자료 해석 40점, 서술형 20점이다. 분량보다 논리의 순서를 본다.",
    24
  );
  assert.equal(chunks.map((chunk) => chunk.text).join(""), "개념 이해 40점, 자료 해석 40점, 서술형 20점이다. 분량보다 논리의 순서를 본다.");
  assert.ok(chunks[0].text.trimEnd().endsWith(","));
  assert.ok(chunks.every((chunk) => chunk.text.trim().length > 0));
});

test("a short sentence is a single chunk", () => {
  const chunks = toChunks("짧다.", 40);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].text, "짧다.");
});

test("chunks are contiguous", () => {
  const chunks = toChunks(LONG_EN, 30);
  let cursor = 0;
  for (const chunk of chunks) {
    assert.equal(chunk.start, cursor);
    cursor = chunk.end;
  }
  assert.equal(cursor, LONG_EN.length);
});

/* ── language ─────────────────────────────────────────────────────────────── */

test("detectLang separates Korean from English", () => {
  assert.equal(detectLang("읽기는 하나의 기술이 아니다."), "ko");
  assert.equal(detectLang("Reading is not one skill."), "en");
  assert.equal(detectLang("수행평가에서 Critical Thinking도 평가한다."), "ko");
});

/* ── document ─────────────────────────────────────────────────────────────── */

test("segment numbers sentences across paragraphs and keeps chunk text intact", () => {
  const doc = segment("첫 문장이다. 두 번째 문장이다.\n\nSecond paragraph has words. And another sentence.");
  const sentences = allSentences(doc);
  assert.equal(doc.length, 2);
  assert.equal(sentences.length, 4);
  assert.deepEqual(
    sentences.map((sentence) => sentence.index),
    [0, 1, 2, 3]
  );
  assert.equal(sentences[0].lang, "ko");
  assert.equal(sentences[2].lang, "en");
  for (const sentence of sentences) {
    assert.equal(
      sentence.chunks.map((chunk) => chunk.text).join(""),
      sentence.text,
      "chunks must reproduce the sentence"
    );
  }
});

test("segment of empty input is empty", () => {
  assert.deepEqual(segment("   \n\n  "), []);
  assert.deepEqual(allSentences(segment("")), []);
});

test("wordCount and readingSeconds return usable numbers", () => {
  assert.ok(wordCount("한국어 문장입니다. English words too.") >= 4);
  assert.equal(wordCount(""), 0);
  const seconds = readingSeconds("Reading is not one skill. It is a set of small conditions.", 1);
  assert.ok(seconds >= 3 && seconds < 60);
  assert.ok(readingSeconds("Reading is not one skill.", 2) < readingSeconds("Reading is not one skill.", 1));
});
