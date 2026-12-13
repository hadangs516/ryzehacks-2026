// Read aloud with the browser's own speech synthesis (Web Speech API).
//
// Design notes
// - One utterance per sentence. Short utterances give sentence-level
//   highlighting, let the reader jump between sentences, and dodge the Chrome
//   bug where a very long utterance cannot be paused.
// - Each sentence is spoken in its own language, so Korean and English in the
//   same passage are both pronounced correctly. In automatic mode a sentence
//   that switches language half-way ("The word 수행평가 means…") is spoken in
//   parts, each in its own voice, because an English voice skips or spells out
//   Hangul and a Korean voice mangles English.
// - The engine can fail quietly: no voice for a language, a voice that has
//   vanished, or an engine that accepts the request and never starts. A missing
//   voice is retried once without it, a part that still fails is skipped, and a
//   request that never starts is given up after a few seconds. Each case is
//   reported through the "error" event, so the page can say what happened
//   instead of showing "Reading" over silence.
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
    error: [],
  };

  // How long an engine may sit on a request before we call it stuck.
  const START_TIMEOUT = 6000;
  // How many parts in a row may fail before reading stops altogether.
  const MAX_SKIPS = 3;

  const state = {
    sentences: [],
    index: -1,
    status: "idle", // idle | speaking | paused
    rate: 1,
    pitch: 1,
    langMode: "auto", // auto | ko | en
    voiceURI: { ko: "", en: "" },
    generation: 0,
    skips: 0,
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

  // `part` is the slice of the sentence being spoken; offsets are reported
  // against the whole sentence so the page can find the word.
  function startFallback(index, part) {
    stopFallback();
    const text = String(part.text || "");
    if (!text.length) return;
    const charsPerSecond = (part.lang === "ko" ? 7 : 14) * (state.rate || 1);
    const duration = Math.max(500, (text.length / charsPerSecond) * 1000);
    const tick = () => {
      const ratio = Math.min(0.98, (Date.now() - fallback.startAt) / duration);
      emit("word", index, part.start + Math.floor(ratio * text.length), 0);
      if (ratio >= 0.98) stopFallback();
    };
    fallback.startAt = Date.now();
    fallback.timer = setInterval(tick, 90);
  }

  function scheduleFallback(index, part) {
    stopFallback();
    fallback.delay = setTimeout(() => {
      fallback.delay = 0;
      startFallback(index, part);
    }, 700);
  }

  const watchdog = { timer: 0 };
  function stopWatchdog() {
    if (watchdog.timer) clearTimeout(watchdog.timer);
    watchdog.timer = 0;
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

  // The pieces a sentence is spoken in. Without language runs, or with a fixed
  // language mode, that is the whole sentence. Otherwise:
  // - Hangul inside an English sentence always gets its own Korean part: an
  //   English voice skips it or reads it out as "unknown character".
  // - English inside a Korean sentence gets its own part only when it is a
  //   phrase (three words or more). Korean voices read "GPA" or "TOEFL" well,
  //   and cutting every acronym out would make the sentence stutter.
  function partsOf(sentence) {
    const text = String((sentence && sentence.text) || "");
    const base = languageOf(sentence);
    const whole = [{ start: 0, end: text.length, text, lang: base }];
    if (state.langMode !== "auto" || !Array.isArray(sentence.runs) || sentence.runs.length < 2) return whole;

    const ownPart = (run) => {
      if (run.lang === base) return false;
      if (run.lang === "ko") return /[\uAC00-\uD7A3]/.test(text.slice(run.start, run.end));
      return (text.slice(run.start, run.end).match(/[A-Za-z][A-Za-z'’-]*/g) || []).length >= 3;
    };

    const parts = [];
    for (const run of sentence.runs) {
      const lang = ownPart(run) ? run.lang : base;
      const last = parts[parts.length - 1];
      if (last && last.lang === lang) {
        last.end = run.end;
        continue;
      }
      parts.push({ start: run.start, end: run.end, lang });
    }
    for (const part of parts) part.text = text.slice(part.start, part.end);
    return parts.filter((part) => /[\p{L}\p{N}]/u.test(part.text)).length > 1
      ? parts.filter((part) => part.text.trim())
      : whole;
  }

  function fail(reason, index, extra = {}) {
    emit("error", { reason, index, ...extra });
  }

  function finish() {
    stopFallback();
    stopWatchdog();
    state.index = Math.max(0, state.sentences.length - 1);
    setStatus("idle");
    emit("sentence", -1);
    emit("finish");
  }

  function speakAt(index, partIndex = 0, { withoutVoice = false } = {}) {
    const sentence = state.sentences[index];
    if (!sentence || !synth || !Utterance) return;

    state.generation += 1;
    const generation = state.generation;
    // The UI shows "reading" from the moment we ask, not from whenever the
    // engine gets round to the first sample.
    setStatus("speaking");
    stopFallback();
    stopWatchdog();
    if (partIndex === 0) {
      emit("sentence", index);
      state.index = index;
      synth.cancel();
    }

    const parts = partsOf(sentence);
    const part = parts[Math.min(partIndex, parts.length - 1)];
    const utterance = new Utterance(part.text);
    const lang = part.lang;
    utterance.lang = lang === "ko" ? "ko-KR" : "en-US";
    utterance.rate = state.rate;
    utterance.pitch = state.pitch;
    const voice = withoutVoice ? null : pickVoice(lang);
    if (voice) utterance.voice = voice;

    const next = () => {
      stopFallback();
      stopWatchdog();
      if (partIndex + 1 < parts.length) speakAt(index, partIndex + 1);
      else if (index + 1 < state.sentences.length) speakAt(index + 1);
      else finish();
    };

    let started = false;
    utterance.onstart = () => {
      if (generation !== state.generation) return;
      started = true;
      stopWatchdog();
      state.skips = 0;
      setStatus("speaking");
      if (partIndex === 0) emit("sentence", index);
      scheduleFallback(index, part);
    };
    utterance.onend = () => {
      if (generation !== state.generation) return;
      next();
    };
    utterance.onerror = (event) => {
      if (generation !== state.generation) return;
      const reason = (event && event.error) || "unknown";
      if (reason === "canceled" || reason === "interrupted") return;
      stopFallback();
      stopWatchdog();
      // A voice that went away, or a language the engine cannot do with the
      // chosen voice: try once more and let the engine pick.
      if ((reason === "voice-unavailable" || reason === "language-unavailable") && !withoutVoice) {
        speakAt(index, partIndex, { withoutVoice: true });
        return;
      }
      // Still failing, or the part is too long for this engine: skip it and
      // read on, unless everything keeps failing.
      if (
        reason === "voice-unavailable" ||
        reason === "language-unavailable" ||
        reason === "text-too-long" ||
        reason === "synthesis-failed"
      ) {
        state.skips += 1;
        fail(reason, index, { lang, skipped: state.skips < MAX_SKIPS });
        if (state.skips < MAX_SKIPS) {
          next();
          return;
        }
      } else {
        fail(reason, index, { lang, skipped: false });
      }
      // A real failure: stop cleanly instead of pretending to read.
      state.skips = 0;
      setStatus("idle");
    };
    utterance.onboundary = (event) => {
      if (generation !== state.generation) return;
      if (typeof event.charIndex === "number") {
        stopFallback(); // real boundaries are better than the estimate
        emit("word", index, part.start + event.charIndex, event.charLength || 0);
      }
    };

    synth.speak(utterance);

    // Some engines take the request and never start: no voices installed, an
    // audio device that is busy, a tab the browser has throttled. Give up after
    // a few seconds instead of showing "Reading" over silence.
    if (!started && generation === state.generation && state.status === "speaking") {
      watchdog.timer = setTimeout(() => {
        watchdog.timer = 0;
        if (generation !== state.generation || state.status !== "speaking") return;
        state.generation += 1;
        stopFallback();
        if (synth) synth.cancel();
        fail("no-start", index, { lang, skipped: false });
        setStatus("idle");
      }, START_TIMEOUT);
      if (typeof watchdog.timer === "object" && watchdog.timer && typeof watchdog.timer.unref === "function") {
        watchdog.timer.unref();
      }
    }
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
        if (sentence) scheduleFallback(state.index, partsOf(sentence)[0]);
        return api;
      }
      speakAt(state.index < 0 ? 0 : state.index);
      return api;
    },

    pause() {
      if (state.status === "speaking" && synth) {
        synth.pause();
        stopFallback();
        stopWatchdog();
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
      stopWatchdog();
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

/**
 * Which of the two reading languages the installed voices cover. The page uses
 * it to warn before reading, not after a silent sentence.
 * @returns {{ko: boolean, en: boolean, total: number}}
 */
export function voiceCoverage(list) {
  const voices = Array.isArray(list) ? list : [];
  const has = (prefix) => voices.some((voice) => String(voice.lang || "").toLowerCase().replace("_", "-").startsWith(prefix));
  return { ko: has("ko"), en: has("en"), total: voices.length };
}
