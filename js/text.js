// Text → readable structure.
//
// Clearline never rewrites a sentence: this module only decides where one
// thought ends and the next begins, so the reading view can give each one room.
// Three levels are produced:
//
//   paragraph  — separated by blank lines (or by list markers)
//   sentence   — Korean and English punctuation, with abbreviation and decimal
//                guards, so "Mr. Kim" and "3.14" stay whole
//   chunk      — a breath-sized piece of a sentence (clause or short phrase),
//                so a long sentence can be read a piece at a time
//
// Everything here is pure: no DOM, no browser APIs, so it can be tested with
// Node's test runner (see tests/text.test.mjs).

const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uAC00-\uD7AF]/;
const LATIN = /[A-Za-z]/;

// Sentence-ending characters, both scripts. "．" is the full-width Korean
// period that arrives when text is copied out of some Hangul documents.
const END_CHARS = ".!?…。！？．⁇⁈⁉";
const CLOSERS = "\"')]}\u201D\u2019\u300B\u300D\u300F\u3011\uFF09\u00BB\u203A\u2019";

// Words that end with a period but never end a sentence.
const ABBREVIATIONS =
  /(?:^|[\s(\[{"'\u201C\u2018\u2014\u2013-])(?:mr|mrs|ms|messrs|dr|prof|rev|hon|sr|jr|vs|inc|ltd|llc|corp|dept|univ|i\.e|e\.g|u\.s|u\.k|cf|ed|eds)\.$/i;

// Words that are only abbreviations when a number or a month follows:
// "No. 5" and "Sat. Dec. 12" stay whole, but "She said no." ends a sentence.
const NUMBER_ABBREVIATIONS =
  /(?:^|[\s(\[{"'\u201C\u2018])(?:no|nos|sat|sun|wed|est|co|st|p|pp|vol|vols|fig|figs|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.$/i;
const AFTER_NUMBER = /^\s*(?:\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b)/i;

// Words that can end a sentence: "Class ends at 3 p.m. The bus leaves at 4."
// They only end it when the next word starts with a capital letter.
const END_ABBREVIATIONS = /(?:^|[\s(\[{"'\u201C\u2018])(?:etc|a\.m|p\.m)\.$/i;

// Clause joints worth cutting at when a sentence is long.
const CLAUSE_PUNCT = ",;:\u2014\u2013\u3001\u00B7\u2026";

const LIST_MARKER =
  /^(?:[\u2022\u00B7\u2219\u25AA\u25E6\u25CB\u25CF\u2023\u2043\u25A0\u25A1\u25B6\u25B7\u203B\u203B\u2039\u203A*\-+\u2013\u2014>]|\(?\d{1,2}[).]|[\u2460-\u2473]|[\u24B6-\u24E9]|[A-Za-z][).]|[ivxlcdmIVXLCDM]{1,5}[).]|[가-힣][).])\s/;

/**
 * Normalise whitespace without touching the words: line endings, tabs,
 * zero-width characters and non-breaking spaces are the things that arrive
 * with text copied out of PDFs and web pages.
 */
export function normalize(raw) {
  return String(raw ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B\u2060\uFEFF]/g, "")
    .replace(/\t/g, " ")
    .replace(/\u00A0/g, " ")
    .replace(/[ ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function isListLine(line) {
  return LIST_MARKER.test(line);
}

function endsSentence(text) {
  return /[.!?\u2026\u3002\uFF01\uFF1F\uFF0E]["')\]\}\u201D\u2019\u300B\u300D\u300F\u3011]*$/.test(
    text.trimEnd()
  );
}

// A PDF hard-wrap leaves the line short of a full stop. Join it back onto the
// next line when the break clearly belongs to the same sentence: the previous
// line was long enough to have been wrapped, or it ended on a comma.
function shouldJoinLines(previous, next) {
  const prev = previous.trimEnd();
  if (!prev) return false;
  if (endsSentence(prev)) return false;
  if (isListLine(next)) return false;
  if (/[-\u00AD]$/.test(prev) && /^[a-z]/.test(next)) return true; // hyphenated break
  if (/[,;\u3001\uFF0C]$/.test(prev)) return true;
  if (prev.length >= 24) return true;
  return false;
}

/**
 * Split raw pasted text into paragraphs.
 *
 * Keeps the text as it was typed — no rewriting, no summarising. The only
 * shape changes are: blank lines separate paragraphs, list markers start a
 * new paragraph, and hard-wrapped lines inside a paragraph are joined again.
 */
export function toParagraphs(raw) {
  const text = normalize(raw);
  if (!text.trim()) return [];

  const paragraphs = [];
  for (const block of text.split(/\n{2,}/)) {
    const lines = block
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) continue;

    let current = "";
    for (const line of lines) {
      if (!current) {
        current = line;
      } else if (isListLine(line) || !shouldJoinLines(current, line)) {
        paragraphs.push(current);
        current = line;
      } else if (/[-\u00AD]$/.test(current) && /^[a-z]/.test(line)) {
        // "read-" + "ing" → "reading"
        current = current.replace(/[-\u00AD]+$/, "") + line;
      } else {
        current = `${current} ${line}`;
      }
    }
    if (current) paragraphs.push(current);
  }
  return paragraphs;
}

// Is the text that ended with this period just a numbering marker ("1.",
// "가.", "iv."), i.e. the start of a list item rather than a sentence?
// Korean markers use the enumeration letters; "네." is a reply, not a marker.
const KOREAN_MARKER = /^[(\[]?[가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허][.)\]]?$/;

function isNumberingMarker(text) {
  if (/^[(\[]?(\d{1,2}|[A-Za-z]|[ivxlcdmIVXLCDM]{1,5})[.)\]]?$/.test(text)) return true;
  return KOREAN_MARKER.test(text);
}

function dotEndsSentence(piece, rest, atParagraphStart) {
  const nextChar = rest[0] ?? "";
  if (/\d/.test(piece[piece.length - 2] || "") && /\d/.test(nextChar)) return false; // 3.14
  // A numbering marker is only a list marker at the start of a paragraph;
  // a one-syllable Korean sentence such as "네." must still end somewhere.
  if (isNumberingMarker(piece) && (atParagraphStart || /\d|[A-Za-z]/.test(piece.replace(/\.$/, "")))) {
    return false;
  }
  // A word that can end a sentence, but only before a capital letter.
  if (END_ABBREVIATIONS.test(piece)) return /^\s*[A-Z]/.test(rest);
  if (isInitialism(piece, rest)) return false; // U.S. · Ph.D. · e.g. · the "p." of "p.m."
  // An abbreviation only when a number or a month follows it.
  if (NUMBER_ABBREVIATIONS.test(piece)) return !AFTER_NUMBER.test(rest);
  if (ABBREVIATIONS.test(piece)) return false;
  if (/[a-z]/.test(nextChar)) return false; // "e.g. and" — never a hard stop
  return true;
}

// Initialisms are the hard case for a punctuation-only splitter: "U.S." has a
// period in the middle of a name, and "Ph.D." has one at the end of a title but
// not at the end of the sentence.
function isInitialism(piece, rest) {
  const match = /([A-Za-z][A-Za-z.]*)$/.exec(piece);
  if (!match) return false;
  const word = match[1];
  const dots = (word.match(/\./g) || []).length;
  const letters = word.replace(/\./g, "");
  if (!letters) return false;
  // Two or more dots inside one word: U.S. · U.S.A. · Ph.D. · e.g. · a.m.
  // (an ellipsis is not this: "Wait..." must still end the sentence)
  if (dots >= 2 && !/\.\./.test(word)) return true;
  if (dots !== 1 || letters.length > 2) return false;
  // "U." before "S." is inside an initialism, and so is the dot of "Ph."
  // before "D." — but "It is." before "She" is an ordinary sentence end.
  return /^[A-Za-z]\./.test(rest.trimStart());
}

/**
 * Turn one paragraph into sentences (Korean and English aware).
 * @returns {string[]}
 */
export function toSentences(paragraph) {
  const text = String(paragraph ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return [];

  const sentences = [];
  let start = 0;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    if (!END_CHARS.includes(ch)) {
      i += 1;
      continue;
    }

    let end = i + 1;
    while (end < text.length && END_CHARS.includes(text[end])) end += 1;

    if (ch === "." || ch === "\uFF0E") {
      const piece = text.slice(start, end).trim();
      if (piece && !dotEndsSentence(piece, text.slice(end), start === 0)) {
        i = end;
        continue;
      }
    }

    // Keep a closing quote or bracket with the sentence it closes.
    let stop = end;
    while (stop < text.length && CLOSERS.includes(text[stop])) stop += 1;

    const sentence = text.slice(start, stop).trim();
    if (sentence) sentences.push(sentence);

    start = stop;
    while (start < text.length && text[start] === " ") start += 1;
    i = start;
  }

  const tail = text.slice(start).trim();
  if (tail) sentences.push(tail);
  return sentences;
}

/**
 * Cut a sentence into breath-sized chunks that fit roughly `maxChars`.
 *
 * Chunks are contiguous slices of the sentence, so joining their `text` back
 * together reproduces the sentence exactly — the reader changes the shape of
 * the text, never its words.
 *
 * @param {string} sentence
 * @param {number} maxChars soft maximum chunk length in characters
 * @returns {{start:number, end:number, text:string}[]}
 */
export function toChunks(sentence, maxChars = 44) {
  const text = String(sentence ?? "");
  if (!text.length) return [];

  const limit = Math.max(16, Math.round(Number(maxChars) || 44));

  // Candidate cut points: after clause punctuation, and before a coordinating
  // conjunction, so a chunk ends where a reader would pause for breath.
  const cuts = new Set();
  for (let i = 0; i < text.length; i += 1) {
    if (CLAUSE_PUNCT.includes(text[i])) {
      let k = i + 1;
      while (k < text.length && text[k] === " ") k += 1;
      cuts.add(k);
    }
  }
  const conjunctions = /\s(?=(?:and|but|or|so|because|while|which|although|however|when|if|then)\s)/gi;
  let match;
  while ((match = conjunctions.exec(text))) cuts.add(match.index);
  const ordered = [...cuts].sort((a, b) => a - b);

  const chunks = [];
  let start = 0;
  while (start < text.length) {
    if (text.length - start <= limit) break;

    const target = start + limit;
    const floor = start + Math.max(12, Math.floor(limit * 0.45));

    let cut = -1;
    for (const candidate of ordered) {
      if (candidate > floor && candidate <= target) cut = candidate;
      if (candidate > target) break;
    }

    if (cut < 0) {
      const before = text.lastIndexOf(" ", target);
      if (before >= floor) {
        cut = before + 1;
      } else {
        const after = text.indexOf(" ", target);
        cut = after !== -1 && after - start <= limit * 1.8 ? after + 1 : target;
      }
    }

    // Never cut between the two halves of an emoji, or before a joiner or a
    // combining mark — a broken emoji is a broken character on screen.
    while (cut < text.length && /[\uDC00-\uDFFF\u200D\uFE0E\uFE0F\u0300-\u036F]/.test(text[cut])) {
      cut += 1;
    }
    if (cut >= text.length) break;

    chunks.push({ start, end: cut, text: text.slice(start, cut) });
    start = cut;
  }
  // A final crumb of a few characters reads worse than a slightly long chunk,
  // so a short tail is folded back into the chunk before it.
  const tail = text.slice(start);
  const previous = chunks[chunks.length - 1];
  if (previous && tail.length < limit * 0.4 && previous.text.length + tail.length <= limit * 1.2) {
    previous.end = text.length;
    previous.text += tail;
  } else {
    chunks.push({ start, end: text.length, text: tail });
  }

  // Merge away any whitespace-only chunk the cut order could produce.
  const merged = [];
  for (const chunk of chunks) {
    if (!chunk.text.trim() && merged.length) {
      const last = merged[merged.length - 1];
      last.end = chunk.end;
      last.text += chunk.text;
    } else {
      merged.push({ ...chunk });
    }
  }
  return merged;
}

/**
 * Which language is this line written in? Used for the voice and the
 * `lang` attribute, so a screen reader pronounces Korean words in Korean
 * and English words in English inside the same passage.
 */
export function detectLang(text) {
  const sample = String(text ?? "");
  let hangul = 0;
  let latin = 0;
  for (const ch of sample) {
    if (HANGUL.test(ch)) hangul += 1;
    else if (LATIN.test(ch)) latin += 1;
  }
  if (!hangul && !latin) return "en";
  return hangul / (hangul + latin) > 0.2 ? "ko" : "en";
}

/**
 * Full segmentation of a document.
 * @returns {{index:number, text:string, sentences:object[]}[]}
 */
export function segment(raw, { maxCharsPerChunk = 44 } = {}) {
  // The limit may be one number or one per language: a Hangul syllable is about
  // twice as wide as a Latin letter, so one count cannot fit both on a line.
  const limitFor = (lang) => {
    if (maxCharsPerChunk && typeof maxCharsPerChunk === "object") {
      return maxCharsPerChunk[lang] ?? maxCharsPerChunk.en ?? 44;
    }
    return maxCharsPerChunk;
  };

  let index = 0;
  return toParagraphs(raw).map((text, p) => {
    const sentences = toSentences(text).map((sentence) => {
      const lang = detectLang(sentence);
      return {
        index: index++,
        paragraph: p,
        text: sentence,
        lang,
        chunks: toChunks(sentence, limitFor(lang)),
      };
    });
    return { index: p, text, sentences };
  });
}

export function allSentences(doc) {
  return doc.flatMap((paragraph) => paragraph.sentences);
}

export function wordCount(text) {
  const cleaned = String(text ?? "").trim();
  if (!cleaned) return 0;
  let words = 0;
  for (const token of cleaned.split(/\s+/)) {
    const hangul = (token.match(/[\uAC00-\uD7AF]/g) || []).length;
    // Korean text pasted without spaces: treat two syllables as a word.
    words += hangul > 1 && !/[A-Za-z0-9]/.test(token) ? Math.ceil(hangul / 2) : 1;
  }
  return words;
}

/**
 * Rough reading time in seconds, used for the "≈ 2 min" line. Korean is
 * counted per character, English per word; both are deliberately generous.
 */
export function readingSeconds(text, rate = 1) {
  const sample = String(text ?? "");
  const hangul = (sample.match(/[\uAC00-\uD7AF]/g) || []).length;
  const latinWords = (sample.replace(/[\uAC00-\uD7AF]/g, " ").match(/[A-Za-z0-9]+/g) || []).length;
  const seconds = (hangul / 420) * 60 + (latinWords / 200) * 60;
  return Math.max(0, Math.round(seconds / (Number(rate) || 1)));
}
