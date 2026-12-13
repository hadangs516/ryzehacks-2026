// What read-aloud does when the browser's voice is missing, partial or broken,
// and how a sentence that switches language is spoken.

import test from "node:test";
import assert from "node:assert/strict";

import { createSpeech, voiceCoverage } from "../js/speech.js";
import { segment, allSentences } from "../js/text.js";

const canMockTimers = Boolean(test.mock && test.mock.timers && typeof test.mock.timers.enable === "function");

class FakeUtterance {
  constructor(text) {
    this.text = text;
  }
}

class FakeSynth {
  constructor(voices = []) {
    this.voices = voices;
    this.history = [];
    this.current = null;
    this.autoStart = true;
  }
  getVoices() {
    return this.voices;
  }
  speak(utterance) {
    this.history.push(utterance);
    this.current = utterance;
    if (this.autoStart && utterance.onstart) utterance.onstart();
  }
  cancel() {
    const running = this.current;
    this.current = null;
    if (running && running.onerror) running.onerror({ error: "canceled" });
  }
  pause() {}
  resume() {}
  end() {
    const running = this.current;
    this.current = null;
    if (running && running.onend) running.onend();
  }
  fail(error) {
    const running = this.current;
    if (running && running.onerror) running.onerror({ error });
  }
}

const VOICES = [
  { voiceURI: "ko-1", name: "Korean", lang: "ko-KR", default: true },
  { voiceURI: "en-1", name: "English", lang: "en-US", default: true },
];

function setup(text, voices = VOICES) {
  const synth = new FakeSynth(voices);
  const speech = createSpeech({ synth, Utterance: FakeUtterance });
  const seen = { errors: [], words: [], status: [], finished: 0 };
  speech.on("error", (info) => seen.errors.push(info));
  speech.on("word", (index, charIndex) => seen.words.push([index, charIndex]));
  speech.on("status", (status) => seen.status.push(status));
  speech.on("finish", () => {
    seen.finished += 1;
  });
  speech.load(allSentences(segment(text)));
  return { synth, speech, seen };
}

/* ── no engine at all ────────────────────────────────────────────────────── */

test("without a speech engine every control is a safe no-op", () => {
  const speech = createSpeech({ synth: null, Utterance: null });
  speech.load(allSentences(segment("One. Two. Three.")));
  assert.equal(speech.supported, false);
  assert.doesNotThrow(() => {
    speech.play();
    speech.toggle();
    speech.pause();
    speech.stop();
  });
  assert.equal(speech.status, "idle");
  speech.next();
  assert.equal(speech.index, 1, "moving still works, so the focus ruler can follow");
});

test("voiceCoverage says which reading languages have a voice", () => {
  assert.deepEqual(voiceCoverage(VOICES), { ko: true, en: true, total: 2 });
  assert.deepEqual(voiceCoverage([{ lang: "en_GB" }]), { ko: false, en: true, total: 1 });
  assert.deepEqual(voiceCoverage(undefined), { ko: false, en: false, total: 0 });
});

/* ── a sentence that switches language ───────────────────────────────────── */

test("Hangul inside an English sentence is spoken by the Korean voice", () => {
  const { synth, speech, seen } = setup("The word 수행평가 means a graded task.");
  speech.play();
  synth.end();
  synth.end();
  synth.end();
  const said = synth.history.map((u) => [u.lang, u.text.trim()]);
  assert.deepEqual(said, [
    ["en-US", "The word"],
    ["ko-KR", "수행평가"],
    ["en-US", "means a graded task."],
  ]);
  assert.equal(seen.finished, 1);
  assert.equal(speech.index, 0, "still one sentence for the reader");
});

test("word offsets from a later part point into the whole sentence", () => {
  const { synth, speech, seen } = setup("The word 수행평가 means a graded task.");
  speech.play();
  synth.end(); // "The word " done, now the Korean part
  synth.current.onboundary({ charIndex: 0, charLength: 4 });
  assert.deepEqual(seen.words.at(-1), [0, "The word ".length]);
});

test("a short acronym inside Korean stays in one Korean utterance", () => {
  const { synth, speech } = setup("1학기 평균 성적(GPA)이 3.0 이상이어야 한다.");
  speech.play();
  assert.equal(synth.history.length, 1);
  assert.equal(synth.history[0].lang, "ko-KR");
});

test("a full English phrase inside Korean gets the English voice", () => {
  const { synth, speech } = setup('자기소개서는 "Why do you want to study abroad?"라는 질문에 답한다.');
  speech.play();
  synth.end();
  synth.end();
  assert.deepEqual(
    synth.history.map((u) => u.lang),
    ["ko-KR", "en-US", "ko-KR"]
  );
});

test("a fixed language mode speaks the sentence whole", () => {
  const { synth, speech } = setup("The word 수행평가 means a graded task.");
  speech.setLangMode("en");
  speech.play();
  assert.equal(synth.history.length, 1);
  assert.equal(synth.history[0].lang, "en-US");
});

/* ── engine errors ───────────────────────────────────────────────────────── */

test("a missing voice is retried once without it, then the part is skipped", () => {
  const { synth, speech, seen } = setup("첫 문장입니다. Second sentence.");
  speech.play();
  assert.equal(synth.history[0].voice.voiceURI, "ko-1");
  synth.fail("voice-unavailable");
  assert.equal(synth.history.length, 2, "retried");
  assert.equal(synth.history[1].voice, undefined, "the retry lets the engine choose");
  assert.equal(synth.history[1].text, "첫 문장입니다.");
  synth.fail("language-unavailable");
  assert.equal(seen.errors.length, 1);
  assert.equal(seen.errors[0].lang, "ko");
  assert.equal(seen.errors[0].skipped, true);
  assert.equal(speech.index, 1, "reading went on with the next sentence");
  assert.equal(synth.history.at(-1).text, "Second sentence.");
  assert.equal(speech.status, "speaking");
});

test("reading stops after three parts in a row fail", () => {
  const { synth, speech, seen } = setup("하나. 둘. 셋. 넷.");
  synth.autoStart = false; // these voices fail before they ever start
  speech.play();
  for (let i = 0; i < 3; i += 1) {
    synth.fail("voice-unavailable"); // retry
    synth.fail("voice-unavailable"); // skip
  }
  assert.equal(speech.status, "idle");
  assert.equal(seen.errors.length, 3);
  assert.equal(seen.errors.at(-1).skipped, false);
});

test("a blocked engine reports why and stops", () => {
  const { synth, speech, seen } = setup("One. Two.");
  speech.play();
  synth.fail("not-allowed");
  assert.equal(speech.status, "idle");
  assert.deepEqual(
    seen.errors.map((e) => e.reason),
    ["not-allowed"]
  );
});

test("an engine that never starts is given up after six seconds", { skip: canMockTimers ? false : "needs Node 20.4+ mock timers" }, (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const { synth, speech, seen } = setup("One. Two.");
  synth.autoStart = false;
  speech.play();
  t.mock.timers.tick(5900);
  assert.equal(speech.status, "speaking");
  t.mock.timers.tick(200);
  assert.equal(speech.status, "idle");
  assert.deepEqual(
    seen.errors.map((e) => e.reason),
    ["no-start"]
  );
});

test("an engine that starts is never flagged by the watchdog", { skip: canMockTimers ? false : "needs Node 20.4+ mock timers" }, (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const { speech, seen } = setup("One. Two.");
  speech.play();
  t.mock.timers.tick(20000);
  assert.equal(seen.errors.length, 0);
  assert.equal(speech.status, "speaking");
});

test("stopping before the engine starts cancels the watchdog", { skip: canMockTimers ? false : "needs Node 20.4+ mock timers" }, (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const { synth, speech, seen } = setup("One. Two.");
  synth.autoStart = false;
  speech.play();
  speech.stop();
  t.mock.timers.tick(20000);
  assert.equal(seen.errors.length, 0);
});
