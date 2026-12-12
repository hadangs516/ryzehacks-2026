// Read aloud with the browser's own speech synthesis (Web Speech API).
//
// Design notes
// - One utterance per sentence. Short utterances give sentence-level
//   highlighting, let the reader jump between sentences, and dodge the Chrome
//   bug where a very long utterance cannot be paused.
// - Each sentence is spoken in its own language, so Korean and English in the
//   same passage are both pronounced correctly.
// - `boundary` events (where supported) report a character offset, which the UI
//   turns into a word highlight; browsers that do not fire it still get the
//   sentence highlight.
// - No API key, no audio upload: the voice runs on the reader's device.
//
// The controller is deliberately free of DOM access and takes its speech engine
// as an argument, so tests/speech.test.mjs can drive it with a fake engine.

export function isSpeechSupported(win = typeof window !== "undefined" ? window : undefined) {
  return Boolean(
    win && "speechSynthesis" in win && typeof win.SpeechSynthesisUtterance === "function"
  );
}

/**
 * @param {object} options
 * @param {object} [options.synth] speechSynthesis-like engine
 * @param {Function} [options.Utterance] SpeechSynthesisUtterance-like constructor
 * @param {Function} [options.voices] () => voice list
 */
export function createSpeech({
  synth = typeof window !== "undefined" ? window.speechSynthesis : null,
  Utterance = typeof window !== "undefined" ? window.SpeechSynthesisUtterance : null,
  voices = () => (synth && typeof synth.getVoices === "function" ? synth.getVoices() : []),
} = {}) {
  const listeners = {
    status: [],
    sentence: [],
    word: [],
    finish: [],
  };

  const state = {
    sentences: [],
    index: -1,
    status: "idle", // idle | speaking | paused
    rate: 1,
    pitch: 1,
    langMode: "auto", // auto | ko | en
    voiceURI: { ko: "", en: "" },
    generation: 0,
  };

  // Some voices never fire `boundary` events (Google voices on Windows, for
  // one). Without them a reader gets audio but no word to follow, so after a
  // short wait we estimate the word from elapsed time — a fallback karaoke
  // cursor that stops as soon as real boundaries arrive.
  const fallback = { delay: 0, timer: 0, startAt: 0 };

  function stopFallback() {
    if (fallback.delay) clearTimeout(fallback.delay);
    if (fallback.timer) clearInterval(fallback.timer);
    fallback.delay = 0;
    fallback.timer = 0;
  }

  function startFallback(index, sentence, lang) {
    stopFallback();
    const text = String(sentence.text || "");
    if (!text.length) return;
    const charsPerSecond = (lang === "ko" ? 7 : 14) * (state.rate || 1);
    const duration = Math.max(500, (text.length / charsPerSecond) * 1000);
    const tick = () => {
      const ratio = Math.min(0.98, (Date.now() - fallback.startAt) / duration);
      emit("word", index, Math.floor(ratio * text.length), 0);
      if (ratio >= 0.98) stopFallback();
    };
    fallback.startAt = Date.now();
    fallback.timer = setInterval(tick, 90);
  }

  function scheduleFallback(index, sentence, lang) {
    stopFallback();
    fallback.delay = setTimeout(() => {
      fallback.delay = 0;
      startFallback(index, sentence, lang);
    }, 700);
  }

  const emit = (type, ...args) => {
    for (const handler of listeners[type]) handler(...args);
  };

  const setStatus = (next) => {
    if (state.status === next) return;
    state.status = next;
    emit("status", next);
  };

  function on(type, handler) {
    if (!listeners[type]) throw new Error(`unknown speech event: ${type}`);
    listeners[type].push(handler);
    return () => {
      listeners[type] = listeners[type].filter((h) => h !== handler);
    };
  }

  function pickVoice(lang) {
    const wanted = lang === "ko" ? "ko" : "en";
    const all = voices() || [];
    const forced = state.voiceURI[wanted];
    if (forced) {
      const chosen = all.find((voice) => voice.voiceURI === forced);
      if (chosen) return chosen;
    }
    const candidates = all.filter((voice) =>
      String(voice.lang || "").toLowerCase().startsWith(wanted)
    );
    if (!candidates.length) return null;
    const exact = candidates.filter((voice) =>
      String(voice.lang || "").toLowerCase().startsWith(wanted === "ko" ? "ko-kr" : "en-us")
    );
    const pool = exact.length ? exact : candidates;
    return pool.find((voice) => voice.default) || pool.find((voice) => voice.localService) || pool[0];
  }

  function languageOf(sentence) {
    if (state.langMode === "ko" || state.langMode === "en") return state.langMode;
    return sentence && sentence.lang === "ko" ? "ko" : "en";
  }

  function finish() {
    stopFallback();
    state.index = Math.max(0, state.sentences.length - 1);
    setStatus("idle");
    emit("sentence", -1);
    emit("finish");
  }

  function speakAt(index) {
    const sentence = state.sentences[index];
    if (!sentence || !synth || !Utterance) return;

    state.generation += 1;
    const generation = state.generation;
    // The UI shows "reading" from the moment we ask, not from whenever the
    // engine gets round to the first sample.
    setStatus("speaking");
    stopFallback();
    emit("sentence", index);
    state.index = index;
    synth.cancel();

    const utterance = new Utterance(sentence.text);
    const lang = languageOf(sentence);
    utterance.lang = lang === "ko" ? "ko-KR" : "en-US";
    utterance.rate = state.rate;
    utterance.pitch = state.pitch;
    const voice = pickVoice(lang);
    if (voice) utterance.voice = voice;

    utterance.onstart = () => {
      if (generation !== state.generation) return;
      setStatus("speaking");
      emit("sentence", index);
      scheduleFallback(index, sentence, lang);
    };
    utterance.onend = () => {
      if (generation !== state.generation) return;
      stopFallback();
      if (index + 1 < state.sentences.length) speakAt(index + 1);
      else finish();
    };
    utterance.onerror = (event) => {
      if (generation !== state.generation) return;
      const reason = event && event.error;
      if (reason === "canceled" || reason === "interrupted") return;
      // A real failure: stop cleanly instead of pretending to read.
      stopFallback();
      setStatus("idle");
    };
    utterance.onboundary = (event) => {
      if (generation !== state.generation) return;
      if (typeof event.charIndex === "number") {
        stopFallback(); // real boundaries are better than the estimate
        emit("word", index, event.charIndex, event.charLength || 0);
      }
    };

    synth.speak(utterance);
  }

  const api = {
    on,

    get supported() {
      return Boolean(synth && Utterance);
    },
    get status() {
      return state.status;
    },
    get index() {
      return state.index;
    },
    get sentenceCount() {
      return state.sentences.length;
    },

    load(sentences) {
      api.stop();
      state.sentences = Array.isArray(sentences) ? sentences.slice() : [];
      state.index = -1;
      emit("sentence", -1);
      return api;
    },

    setIndex(index) {
      const next = Math.max(0, Math.min(state.sentences.length - 1, index));
      if (!state.sentences.length) return api;
      state.index = next;
      emit("sentence", next);
      return api;
    },

    play() {
      if (!state.sentences.length) return api;
      if (state.status === "paused" && synth) {
        synth.resume();
        setStatus("speaking");
        const sentence = state.sentences[state.index];
        if (sentence) scheduleFallback(state.index, sentence, languageOf(sentence));
        return api;
      }
      speakAt(state.index < 0 ? 0 : state.index);
      return api;
    },

    pause() {
      if (state.status === "speaking" && synth) {
        synth.pause();
        stopFallback();
        setStatus("paused");
      }
      return api;
    },

    toggle() {
      if (state.status === "speaking") return api.pause();
      return api.play();
    },

    stop() {
      state.generation += 1;
      stopFallback();
      if (synth) synth.cancel();
      if (state.status !== "idle") setStatus("idle");
      emit("sentence", -1);
      return api;
    },

    next() {
      if (!state.sentences.length) return api;
      const target = Math.min(state.sentences.length - 1, Math.max(0, state.index) + 1);
      if (state.status === "speaking" || state.status === "paused") speakAt(target);
      else api.setIndex(target);
      return api;
    },

    previous() {
      if (!state.sentences.length) return api;
      const target = Math.max(0, Math.max(0, state.index) - 1);
      if (state.status === "speaking" || state.status === "paused") speakAt(target);
      else api.setIndex(target);
      return api;
    },

    jump(index) {
      if (!state.sentences.length) return api;
      if (state.status === "speaking" || state.status === "paused") speakAt(index);
      else api.setIndex(index);
      return api;
    },

    restart() {
      if (state.status === "speaking" || state.status === "paused") speakAt(Math.max(0, state.index));
      return api;
    },

    setRate(value) {
      const next = Math.max(0.5, Math.min(2, Number(value) || 1));
      const changed = next !== state.rate;
      state.rate = next;
      if (changed && state.status === "speaking") api.restart();
      return api;
    },

    setPitch(value) {
      state.pitch = Math.max(0.5, Math.min(2, Number(value) || 1));
      return api;
    },

    setLangMode(mode) {
      state.langMode = mode === "ko" || mode === "en" ? mode : "auto";
      return api;
    },

    setVoice(lang, voiceURI) {
      if (lang === "ko" || lang === "en") state.voiceURI[lang] = String(voiceURI || "");
      return api;
    },

    get rate() {
      return state.rate;
    },
    get pitch() {
      return state.pitch;
    },
    get langMode() {
      return state.langMode;
    },
  };

  return api;
}
