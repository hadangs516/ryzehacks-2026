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

/* ── abbreviations and initialisms ────────────────────────────────────────── */

test("initialisms are not split down the middle", () => {
  assert.deepEqual(toSentences("He moved to the U.S. in 2019 and stayed."), [
    "He moved to the U.S. in 2019 and stayed.",
  ]);
  assert.deepEqual(toSentences("The U.K. and the U.S. signed it. Then they left."), [
    "The U.K. and the U.S. signed it.",
    "Then they left.",
  ]);
  assert.deepEqual(toSentences("The U.S. economy grew. Nobody expected that."), [
    "The U.S. economy grew.",
    "Nobody expected that.",
  ]);
});

test("a degree title keeps its dot without swallowing the rest", () => {
  assert.deepEqual(toSentences("She earned a Ph.D. in 2020 and left."), [
    "She earned a Ph.D. in 2020 and left.",
  ]);
});

test("short ordinary words still end a sentence", () => {
  assert.deepEqual(toSentences("It is fine. She knows."), ["It is fine.", "She knows."]);
  assert.deepEqual(toSentences("Yes. She left."), ["Yes.", "She left."]);
  assert.deepEqual(toSentences("Wait... Then go."), ["Wait...", "Then go."]);
});

test("a quoted initialism is left whole", () => {
  assert.deepEqual(toSentences('He said "U.S." twice. Then left.'), [
    'He said "U.S." twice.',
    "Then left.",
  ]);
});

test("a one-syllable Korean reply is a sentence, a list letter is not", () => {
  assert.deepEqual(toSentences("네. 알겠습니다."), ["네.", "알겠습니다."]);
  assert.deepEqual(toSentences("가. 첫째 항목"), ["가. 첫째 항목"]);
});

test("everyday words that look like abbreviations still end a sentence", () => {
  assert.deepEqual(toSentences("The cat sat. She said no. Then she left."), [
    "The cat sat.",
    "She said no.",
    "Then she left.",
  ]);
  assert.deepEqual(toSentences("See No. 5 on Sat. Dec. 12."), ["See No. 5 on Sat. Dec. 12."]);
});

test("etc. and p.m. end a sentence only before a capital", () => {
  assert.deepEqual(toSentences("Class ends at 3 p.m. The bus leaves at 4."), [
    "Class ends at 3 p.m.",
    "The bus leaves at 4.",
  ]);
  assert.deepEqual(toSentences("Pens, paper, etc. are on the desk."), [
    "Pens, paper, etc. are on the desk.",
  ]);
});

test("emoji joiners survive normalisation and are never cut", () => {
  assert.equal(normalize("가족 👨‍👩‍👧 사진"), "가족 👨‍👩‍👧 사진");
  assert.equal(normalize("a\u200Bb\uFEFF"), "ab");
  for (let limit = 16; limit < 40; limit += 1) {
    for (const chunk of toChunks("a" + "😀".repeat(40) + " 끝", limit)) {
      assert.ok(!/[\uD800-\uDBFF]$/.test(chunk.text), `limit ${limit}: chunk ends inside an emoji`);
    }
  }
});

test("Korean gets its own chunk length", () => {
  const doc = segment("가나다라 마바사아 자차카타 파하가나 다라마바 사아자차 카타파하.", {
    maxCharsPerChunk: { ko: 16, en: 40 },
  });
  for (const chunk of doc[0].sentences[0].chunks) {
    assert.ok(chunk.text.trim().length <= 17, chunk.text);
  }
});

test("property: chunks always rejoin into their sentence, text is never invented", () => {
  const parts = [
    "학생들은", "읽기를", "어려워한다.", "Mr.", "Dr.", "e.g.", "3.14", "U.S.", "p.m.", "no.",
    "etc.", "sat.", "네.", "Yes.", "…", "!", "?", ",", ";", ":", "—", '"quoted."', "(괄호)",
    "😀", "👨‍👩‍👧", "1.", "가.", "①", "•", "Kim", "the", "reader", "했다.그리고", "No. 5",
  ];
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let n = 0; n < 500; n += 1) {
    let raw = "";
    const length = 5 + Math.floor(rand() * 40);
    for (let i = 0; i < length; i += 1) raw += parts[Math.floor(rand() * parts.length)] + (rand() < 0.8 ? " " : "");
    const limit = 16 + Math.floor(rand() * 40);
    for (const paragraph of segment(raw, { maxCharsPerChunk: limit })) {
      for (const sentence of paragraph.sentences) {
        assert.equal(sentence.chunks.map((chunk) => chunk.text).join(""), sentence.text, JSON.stringify(raw));
        for (const chunk of sentence.chunks) {
          assert.ok(chunk.text.length > 0);
          assert.ok(!/[\uD800-\uDBFF]$/.test(chunk.text));
        }
      }
    }
  }
});
