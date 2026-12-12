import test from "node:test";
import assert from "node:assert/strict";

import { createSpeech, isSpeechSupported } from "../js/speech.js";

// `t.mock.timers` arrived in Node 20.4. On an older Node the two timing tests
// are skipped instead of failing the suite.
const canMockTimers = Boolean(test.mock && test.mock.timers && typeof test.mock.timers.enable === "function");

/* A small stand-in for the Web Speech API, so the controller can be tested
   without a browser. It records what was asked of it and lets a test fire the
   events the real engine would fire. */

class FakeUtterance {
  constructor(text) {
    this.text = text;
    this.lang = "";
    this.rate = 1;
    this.pitch = 1;
    this.voice = null;
    this.onstart = null;
    this.onend = null;
    this.onerror = null;
    this.onboundary = null;
  }
}

class FakeSynth {
  constructor(voices = []) {
    this.voices = voices;
    this.current = null;
    this.history = [];
    this.cancelCount = 0;
    this.pauseCount = 0;
    this.resumeCount = 0;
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
    this.cancelCount += 1;
    const running = this.current;
    this.current = null;
    if (running && running.onerror) running.onerror({ error: "canceled" });
  }
  pause() {
    this.pauseCount += 1;
  }
  resume() {
    this.resumeCount += 1;
  }
  // test helpers
  end() {
    const running = this.current;
    this.current = null;
    if (running && running.onend) running.onend();
  }
  boundary(charIndex, charLength = 1) {
    const running = this.current;
    if (running && running.onboundary) running.onboundary({ charIndex, charLength });
  }
}

const SENTENCES = [
  { index: 0, text: "Reading is not one skill.", lang: "en" },
  { index: 1, text: "읽기는 기술 하나가 아니다.", lang: "ko" },
  { index: 2, text: "It is a set of conditions.", lang: "en" },
];

const VOICES = [
  { voiceURI: "ko-kr-1", name: "Korean One", lang: "ko-KR", default: true, localService: true },
  { voiceURI: "en-us-1", name: "English One", lang: "en-US", default: true, localService: true },
  { voiceURI: "en-gb-1", name: "English Two", lang: "en-GB", default: false, localService: true },
];

function setup(sentences = SENTENCES, voices = VOICES) {
  const synth = new FakeSynth(voices);
  const speech = createSpeech({ synth, Utterance: FakeUtterance });
  const seen = { sentences: [], words: [], status: [], finished: 0 };
  speech.on("sentence", (index) => seen.sentences.push(index));
  speech.on("word", (index, charIndex, length) => seen.words.push([index, charIndex, length]));
  speech.on("status", (status) => seen.status.push(status));
  speech.on("finish", () => {
    seen.finished += 1;
  });
  speech.load(sentences);
  return { synth, speech, seen };
}

test("isSpeechSupported is false without a speech engine", () => {
  assert.equal(isSpeechSupported(undefined), false);
  assert.equal(isSpeechSupported({}), false);
});

test("play speaks the first sentence and reports the position", () => {
  const { synth, speech, seen } = setup();
  assert.equal(speech.status, "idle");
  speech.play();
  assert.equal(speech.status, "speaking");
  assert.equal(speech.index, 0);
  assert.equal(synth.history.at(-1).text, SENTENCES[0].text);
  assert.equal(synth.history.at(-1).lang, "en-US");
  assert.ok(seen.sentences.includes(0));
  assert.deepEqual(seen.status, ["speaking"]);
});

test("each sentence is spoken in its own language and voice", () => {
  const { synth, speech } = setup();
  speech.play();
  synth.end(); // finish sentence 0, start 1 (Korean)
  assert.equal(speech.index, 1);
  assert.equal(synth.history.at(-1).lang, "ko-KR");
  assert.equal(synth.history.at(-1).voice.voiceURI, "ko-kr-1");
  synth.end(); // sentence 2, English again
  assert.equal(speech.index, 2);
  assert.equal(synth.history.at(-1).lang, "en-US");
  assert.equal(synth.history.at(-1).voice.voiceURI, "en-us-1");
});

test("an utterance ending moves to the next sentence and then finishes", () => {
  const { synth, speech, seen } = setup();
  speech.play();
  synth.end();
  synth.end();
  assert.equal(speech.index, 2);
  synth.end();
  assert.equal(speech.status, "idle");
  assert.equal(seen.finished, 1);
  assert.equal(speech.index, 2, "the last sentence stays the position after finishing");
});

test("pause and resume are passed to the engine", () => {
  const { synth, speech, seen } = setup();
  speech.play();
  speech.pause();
  assert.equal(synth.pauseCount, 1);
  assert.equal(speech.status, "paused");
  speech.play(); // play while paused means resume
  assert.equal(synth.resumeCount, 1);
  assert.equal(speech.status, "speaking");
  assert.ok(seen.status.includes("paused"));
});

test("toggle switches between speaking and paused", () => {
  const { speech } = setup();
  speech.play();
  speech.toggle();
  assert.equal(speech.status, "paused");
  speech.toggle();
  assert.equal(speech.status, "speaking");
});

test("next and previous move the position, and speak when already reading", () => {
  const { synth, speech } = setup();
  speech.next();
  assert.equal(speech.index, 1);
  assert.equal(speech.status, "idle", "moving while idle does not start reading");
  speech.next();
  assert.equal(speech.index, 2);
  speech.next();
  assert.equal(speech.index, 2, "does not run past the last sentence");
  speech.previous();
  assert.equal(speech.index, 1);

  speech.play();
  const before = synth.history.length;
  speech.next();
  assert.equal(speech.index, 2);
  assert.equal(synth.history.length, before + 1);
  assert.equal(synth.history.at(-1).text, SENTENCES[2].text);
});

test("stop cancels the engine and clears the position", () => {
  const { synth, speech, seen } = setup();
  speech.play();
  speech.stop();
  assert.equal(speech.status, "idle");
  assert.ok(synth.cancelCount >= 1);
  assert.equal(seen.sentences.at(-1), -1);
});

test("rate and pitch reach the engine", () => {
  const { synth, speech } = setup();
  speech.setRate(1.5);
  speech.setPitch(0.8);
  speech.play();
  assert.equal(synth.history.at(-1).rate, 1.5);
  assert.equal(synth.history.at(-1).pitch, 0.8);
});

test("changing the rate mid-sentence restarts the current sentence", () => {
  const { synth, speech } = setup();
  speech.play();
  const before = synth.history.length;
  speech.setRate(0.8);
  assert.equal(synth.history.length, before + 1);
  assert.equal(synth.history.at(-1).rate, 0.8);
  assert.equal(speech.index, 0);
});

test("a fixed language mode overrides the per-sentence language", () => {
  const { synth, speech } = setup();
  speech.setLangMode("en");
  speech.play();
  synth.end();
  assert.equal(synth.history.at(-1).lang, "en-US");
  speech.setLangMode("ko");
  speech.restart();
  assert.equal(synth.history.at(-1).lang, "ko-KR");
});

test("a forced voice is used when it is available", () => {
  const { synth, speech } = setup();
  speech.setVoice("en", "en-gb-1");
  speech.play();
  assert.equal(synth.history.at(-1).voice.voiceURI, "en-gb-1");
});

test("boundary events are surfaced with the sentence index and offset", () => {
  const { synth, speech, seen } = setup();
  speech.play();
  synth.boundary(8, 2);
  assert.deepEqual(seen.words.at(-1), [0, 8, 2]);
});

test("a cancelled utterance does not advance twice", () => {
  const { synth, speech } = setup();
  speech.play();
  synth.end(); // sentence 0 ends → sentence 1 starts, and cancel fires on the old one
  assert.equal(speech.index, 1);
  synth.end();
  assert.equal(speech.index, 2);
  assert.equal(speech.status, "speaking");
});

test("a real engine error stops cleanly", () => {
  const { synth, speech } = setup();
  speech.play();
  synth.current.onerror({ error: "not-allowed" });
  assert.equal(speech.status, "idle");
});

test("loading new sentences resets the position", () => {
  const { speech, seen } = setup();
  speech.play();
  speech.load([{ index: 0, text: "Only one.", lang: "en" }]);
  assert.equal(speech.index, -1);
  assert.equal(speech.status, "idle");
  assert.equal(seen.sentences.at(-1), -1);
});

test("jump speaks when reading and only moves when idle", () => {
  const { synth, speech } = setup();
  speech.jump(2);
  assert.equal(speech.index, 2);
  assert.equal(speech.status, "idle");
  speech.play();
  synth.end(); // last sentence ends → finish
  assert.equal(speech.status, "idle");
});

test("the interface reads as speaking before the engine starts a sample", () => {
  const synth = new FakeSynth(VOICES);
  synth.autoStart = false; // a slow (or silent) engine
  const speech = createSpeech({ synth, Utterance: FakeUtterance });
  speech.load(SENTENCES);
  speech.play();
  assert.equal(speech.status, "speaking");
  assert.equal(speech.index, 0);
});

test("without boundary events the word highlight falls back to elapsed time", { skip: canMockTimers ? false : "needs Node 20.4+ mock timers" }, (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const synth = new FakeSynth(VOICES);
  const speech = createSpeech({ synth, Utterance: FakeUtterance });
  const words = [];
  speech.on("word", (index, charIndex) => words.push([index, charIndex]));
  speech.load([{ index: 0, text: "Reading is not one skill at all.", lang: "en" }]);
  speech.play();

  t.mock.timers.tick(700); // the grace period for a real boundary event
  assert.equal(words.length, 0);
  t.mock.timers.tick(600);
  assert.ok(words.length > 0, "the fallback should have started reporting words");
  assert.ok(words.every(([index]) => index === 0));
  assert.ok(words.some(([, char]) => char > 0));

  speech.stop();
  const count = words.length;
  t.mock.timers.tick(2000);
  assert.equal(words.length, count, "stopping clears the fallback timer");
});

test("a real boundary event wins and stops the estimate", { skip: canMockTimers ? false : "needs Node 20.4+ mock timers" }, (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const synth = new FakeSynth(VOICES);
  const speech = createSpeech({ synth, Utterance: FakeUtterance });
  const words = [];
  speech.on("word", (index, charIndex) => words.push([index, charIndex]));
  speech.load(SENTENCES);
  speech.play();
  synth.boundary(9, 4);
  t.mock.timers.tick(3000);
  assert.deepEqual(words, [[0, 9]]);
});
