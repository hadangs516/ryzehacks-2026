// Edge cases a real reader runs into: nothing pasted, a whole textbook
// chapter pasted, Korean and English in one paragraph, and text copied out of
// a PDF with its line breaks and page numbers still in it.

import test from "node:test";
import assert from "node:assert/strict";

import {
  normalize,
  toParagraphs,
  toSentences,
  splitLong,
  segment,
  allSentences,
  langRuns,
  displayWidth,
  MAX_SENTENCE,
} from "../js/text.js";

const squash = (text) => text.replace(/\s+/g, "");

/* ── empty input ─────────────────────────────────────────────────────────── */

test("empty, null and whitespace-only input give an empty document", () => {
  for (const raw of ["", null, undefined, " ", "\n\n\n", "\t \t", "　　", "   \n ", " \r\n \r\n "]) {
    assert.deepEqual(segment(raw), [], `input ${JSON.stringify(raw)}`);
    assert.deepEqual(toParagraphs(raw), []);
    assert.deepEqual(toSentences(raw), []);
  }
});

test("odd spaces from PDFs and word processors become plain spaces", () => {
  assert.equal(normalize("a b　c d"), "a b c d");
  assert.equal(normalize("one two"), "one\ntwo");
});

test("displayWidth counts Hangul as two columns", () => {
  assert.equal(displayWidth("abc"), 3);
  assert.equal(displayWidth("가나다"), 6);
  assert.equal(displayWidth("A가"), 3);
});

/* ── very large input ────────────────────────────────────────────────────── */

const PARAGRAPH =
  "Reading on a phone at night is hard, e.g. when the U.S. edition uses 9 pt type. " +
  "한 문단 안에 한국어와 English가 섞여 있으면 더 어렵다. " +
  "Dr. Kim said the test starts at 9 a.m. sharp. 정답은 3.5점이다.\n\n";

test("a 100,000+ character text is segmented quickly and without losing a character", () => {
  const raw = PARAGRAPH.repeat(Math.ceil(120000 / PARAGRAPH.length));
  assert.ok(raw.length > 100000);
  const started = performance.now();
  const doc = segment(raw);
  const elapsed = performance.now() - started;
  const sentences = allSentences(doc);
  assert.ok(elapsed < 2000, `took ${Math.round(elapsed)} ms`);
  assert.equal(squash(sentences.map((s) => s.text).join("")), squash(raw));
  assert.ok(sentences.every((s, i) => s.index === i), "indexes run 0..n-1");
  assert.ok(sentences.length > 1000);
});

test("many abbreviations in one paragraph no longer take quadratic time", () => {
  // Before 2nd round: 140,000 characters of this took about nine seconds.
  const raw = "see e.g. this ".repeat(20000);
  const started = performance.now();
  const sentences = toSentences(raw);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1500, `took ${Math.round(elapsed)} ms`);
  assert.equal(squash(sentences.join("")), squash(raw));
});

test("a huge paragraph with no punctuation is cut into readable sentences", () => {
  const raw = "word ".repeat(30000).trim(); // 149,999 characters, not one full stop
  const sentences = toSentences(raw);
  assert.ok(sentences.length > 400);
  assert.ok(sentences.every((s) => s.length <= MAX_SENTENCE), "every part fits the limit");
  assert.equal(sentences.join(" "), raw, "only ever cut at spaces");
});

test("splitLong prefers clause punctuation and never breaks a word", () => {
  const long = `${"alpha beta gamma delta, ".repeat(20)}end`;
  const parts = splitLong(long, 120);
  assert.ok(parts.length > 1);
  assert.ok(parts.every((p) => p.length <= 120));
  assert.ok(parts.slice(0, -1).every((p) => p.endsWith(",")), "cut after commas");
  assert.equal(parts.join(" "), long);
  const url = `https://example.com/${"x".repeat(400)}`;
  assert.deepEqual(splitLong(url, 100), [url], "a run with no space is left whole");
});

/* ── Korean and English in one paragraph ─────────────────────────────────── */

test("language runs mark the English inside a Korean sentence and the reverse", () => {
  const en = "The word 수행평가 means a graded task.";
  const runs = langRuns(en, "en");
  assert.deepEqual(
    runs.map((r) => [r.lang, en.slice(r.start, r.end).trim()]),
    [
      ["en", "The word"],
      ["ko", "수행평가"],
      ["en", "means a graded task."],
    ]
  );
  const ko = "이른바 Critical Thinking도 함께 평가한다.";
  assert.deepEqual(
    langRuns(ko, "ko").map((r) => r.lang),
    ["ko", "en", "ko"]
  );
  // runs cover the sentence end to end
  for (const text of [en, ko]) {
    const r = langRuns(text, "en");
    assert.equal(r[0].start, 0);
    assert.equal(r.at(-1).end, text.length);
    for (let i = 1; i < r.length; i += 1) assert.equal(r[i].start, r[i - 1].end);
  }
});

test("segment attaches language runs to every sentence", () => {
  const [sentence] = allSentences(segment("The word 수행평가 means a graded task."));
  assert.equal(sentence.lang, "en");
  assert.ok(sentence.runs.some((run) => run.lang === "ko"));
});

test("mixed sentences split where they should, and only there", () => {
  assert.deepEqual(toSentences("마감은 12:00 p.m. KST까지입니다. 늦으면 안 됩니다."), [
    "마감은 12:00 p.m. KST까지입니다.",
    "늦으면 안 됩니다.",
  ]);
  assert.deepEqual(toSentences('자기소개서는 "Why study abroad?"라는 질문에 답한다. 분량은 500단어다.'), [
    '자기소개서는 "Why study abroad?"라는 질문에 답한다.',
    "분량은 500단어다.",
  ]);
  assert.deepEqual(toSentences("Class ends at 3 p.m. The bus leaves at 4."), [
    "Class ends at 3 p.m.",
    "The bus leaves at 4.",
  ]);
  assert.deepEqual(toSentences("밑줄 친 부분의 의미를 쓰시오. (5점)"), ["밑줄 친 부분의 의미를 쓰시오. (5점)"]);
  assert.deepEqual(toSentences("In the U.S. and the U.K. it differs. 한국은 다르다."), [
    "In the U.S. and the U.K. it differs.",
    "한국은 다르다.",
  ]);
});

/* ── text copied out of a PDF ────────────────────────────────────────────── */

test("hard line breaks inside a paragraph are joined", () => {
  const raw =
    "Researchers have noticed that some students read slowly not because they\n" +
    "lack vocabulary, but because the page itself works against them, and the\n" +
    "effect is strongest late at night.";
  const paragraphs = toParagraphs(raw);
  assert.equal(paragraphs.length, 1);
  assert.ok(paragraphs[0].includes("because they lack vocabulary"));
});

test("a page number in the middle of a paragraph is dropped and the paragraph mended", () => {
  const raw =
    "선발된 학생은 3월 중 사전 교육에 반드시 참여해야 하며, 불참하면 선발이\n" +
    "\n- 2 -\n\n" +
    "취소될 수 있습니다.";
  const paragraphs = toParagraphs(raw);
  assert.equal(paragraphs.length, 1);
  assert.ok(!/- 2 -/.test(paragraphs[0]));
  assert.ok(paragraphs[0].includes("선발이 취소될"));

  const english = "The results were clear, and the\n\n12\n\nstudents asked for more time.";
  assert.equal(toParagraphs(english).length, 1);
  assert.ok(toParagraphs(english)[0].includes("the students asked"));
  assert.deepEqual(toParagraphs("Page 3 of 10\n\nA sentence."), ["A sentence."]);
});

test("words hyphenated across a line break are rejoined, real compounds kept", () => {
  assert.ok(toParagraphs("The infor-\nmation was clear.")[0].includes("information"));
  assert.ok(toParagraphs("Low self-\nesteem is common.")[0].includes("self-esteem"));
});

test("Korean wrapped lines join, but headings and list items stay apart", () => {
  const raw = [
    "2027학년도 해외 교류 프로그램 안내",
    "",
    "1. 지원 자격: 2학년 재학생 중 1학기 평균 성적이 3.0 이상이고, 영어 공인",
    "성적을 제출할 수 있는 학생.",
    "2. 제출 서류: 신청서, 자기소개서, 담임 교사 추천서.",
  ].join("\n");
  const paragraphs = toParagraphs(raw);
  assert.equal(paragraphs[0], "2027학년도 해외 교류 프로그램 안내");
  assert.ok(paragraphs[1].startsWith("1. 지원 자격"));
  assert.ok(paragraphs[1].includes("영어 공인 성적을"));
  assert.ok(paragraphs[2].startsWith("2. 제출 서류"));
});

test("a double-spaced PDF copy (a blank line after every line) is read as prose", () => {
  const raw = [
    "Reading is not one skill. It is a set of",
    "small conditions that have to line up: enough",
    "light, enough contrast, not too much noise, and",
    "letters far enough apart for the eye to rest.",
  ].join("\n\n");
  const paragraphs = toParagraphs(raw);
  assert.equal(paragraphs.length, 1);
  assert.ok(paragraphs[0].includes("set of small conditions"));
});
