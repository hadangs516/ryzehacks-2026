// Read aloud with the browser's own speech synthesis (Web Speech API).
//
// Scaffold status: not wired into the UI yet. The plan for the build step:
//   - pick a voice per language (ko-KR / en-US) from speechSynthesis.getVoices()
//   - speak sentence by sentence so we can highlight the current sentence
//   - use the `boundary` event for word-level highlighting where supported
//   - expose play / pause / stop, rate and pitch
//   - degrade quietly on browsers without speechSynthesis (button stays disabled,
//     everything else in the app keeps working)
// No API key and no audio upload: the voice runs on the reader's device.

export function isSpeechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Planned: read a list of sentences, calling onSentence(index) as each starts.
 * @returns {{ stop: () => void, pause: () => void, resume: () => void }}
 */
export function speakSentences(_sentences, _options = {}) {
  // TODO(build): queue utterances, raise the sentence highlight, handle cancel.
  return {
    stop() {},
    pause() {},
    resume() {},
  };
}
