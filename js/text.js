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
const HANGUL_LETTER = /[\uAC00-\uD7A3\u3131-\u318E]/;
const TIME_ZONE_AFTER = /^\s*(?:KST|JST|UTC|GMT|[ECMP][SD]T|BST|CET|CEST|AEST|AEDT|HKT|SGT|IST)(?![A-Za-z])/;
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
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u2028\u2029\u000B\u000C\u0085]/g, "\n")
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

// How wide a line is on screen, in "Latin letter" units: a Hangul syllable or
// a CJK character takes about two. A Korean PDF line of 20 syllables is as wide
// as an English line of 40 letters, so a plain character count would treat
// every wrapped Korean line as a short heading.
export function displayWidth(text) {
  let width = 0;
  for (const ch of String(text ?? "")) {
    width += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
  }
  return width;
}

// Page furniture that PDF copy-paste drags into the text. "- 3 -" and
// "Page 3 of 10" are never content; a bare "3" or "3 / 10" only counts when it
// sits inside a sentence that a page break cut in two.
const PAGE_MARK = /^(?:[-–—]\s*\d{1,4}\s*[-–—]|(?:page|p\.|pg\.?)\s*\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?|\d{1,4}\s*(?:쪽|페이지)(?:\s*\/\s*\d{1,4})?)$/i;
const WEAK_PAGE_MARK = /^\d{1,4}(?:\s*\/\s*\d{1,4})?$/;

// Hyphens that belong to the word, not to the line break: "self-\nesteem" is
// "self-esteem", while "hyphen-\nated" is "hyphenated".
const KEEP_HYPHEN = /(?:^|[^A-Za-z])(?:self|well|non|multi|cross|semi|half|long|short|full|world|state|first|second|third)-$/i;

function hyphenBreak(prev, next) {
  return /[A-Za-z][-­]$/.test(prev) && /^[a-z]/.test(next);
}

function joinHyphen(prev, next) {
  // "self-" + "esteem" keeps its hyphen; "self-" + "ish" is a layout break of
  // "selfish", so a short tail joins without one.
  const tail = /^[a-z]+/.exec(next)[0];
  if (KEEP_HYPHEN.test(prev) && tail.length >= 4) return prev + next;
  return prev.replace(/[-­]+$/, "") + next; // read- + ing → reading
}

// A PDF hard-wrap leaves the line short of a full stop. Join it back onto the
// next line when the break clearly belongs to the same sentence: the line ended
// on a comma or a hyphen, the next line carries on in lower case, or the line
// was about as wide as the widest line around it (it was wrapped, it is not a
// heading).
function shouldJoinLines(prevLine, next, blockWidth, markerChecked = false) {
  const prev = prevLine.trimEnd();
  if (!prev) return false;
  if (endsSentence(prev)) return false;
  if (!markerChecked && isListLine(next)) return false;
  if (hyphenBreak(prev, next)) return true;
  if (/[,;、，]$/.test(prev)) return true;
  const width = displayWidth(prev);
  if (/^[a-z]/.test(next) && width >= 12) return true;
  if (width >= 24 && width >= blockWidth * 0.55) return true;
  return false;
}

// "다. " at the start of a line is either the third item of a 가·나·다 list or
// the last syllable of "아니다." pushed onto a new line by a hard wrap. It is
// the wrap when the paragraph so far is not a lettered list, the line before
// was a full, unfinished line, and it did not end on a colon.
function koreanLetterContinues(paragraph, prevLine, line, blockWidth) {
  if (!/^[가-힣][.)]\s/.test(line)) return false;
  if (/^[(\[]?[가-힣][.)]\s/.test(paragraph)) return false;
  const prev = prevLine.trimEnd();
  if (!prev || endsSentence(prev) || /[:：]$/.test(prev)) return false;
  const width = displayWidth(prev);
  return width >= 24 && width >= blockWidth * 0.55;
}

function splitBlocks(text) {
  const blocks = [];
  let pageBreak = false; // the block before ended with a page footer
  for (const block of text.split(/\n{2,}/)) {
    const raw = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const lines = raw.filter((line) => !PAGE_MARK.test(line));
    if (!lines.length) {
      if (raw.length) pageBreak = true;
      continue;
    }
    // A paragraph cut in two by a page footer ("- 2 -") is put back together
    // when the line before the footer was a wrapped, unfinished one.
    const prev = blocks[blocks.length - 1];
    const footerBefore = pageBreak || PAGE_MARK.test(raw[0]);
    pageBreak = PAGE_MARK.test(raw[raw.length - 1]);
    if (footerBefore && prev) {
      const wide = Math.max(...prev.map(displayWidth));
      const last = prev[prev.length - 1];
      if (!isListLine(last) && !isListLine(lines[0]) && shouldJoinLines(last, lines[0], wide)) {
        prev.push(...lines);
        continue;
      }
    }
    blocks.push(lines);
  }
  return blocks;
}

// Some PDF viewers paste every visual line as its own paragraph ("line\n\nline
// \n\nline"). When almost every block is one unfinished line, the blank lines
// are line breaks, not paragraph breaks.
function looksDoubleSpaced(blocks) {
  if (blocks.length < 4) return false;
  const single = blocks.filter((lines) => lines.length === 1);
  if (single.length / blocks.length < 0.75) return false;
  const open = single.filter((lines) => !endsSentence(lines[0]) && !isListLine(lines[0]));
  return open.length / single.length >= 0.5;
}

// A bare page number between two halves of one sentence: drop it, and join the
// halves when the line before it was a wrapped one.
function dropPageNumbers(blocks) {
  const out = [];
  for (let b = 0; b < blocks.length; b += 1) {
    const lines = [];
    const block = blocks[b];
    for (let i = 0; i < block.length; i += 1) {
      const line = block[i];
      const prev = lines.length ? lines[lines.length - 1] : out.length ? out[out.length - 1].at(-1) : "";
      const hasNext = i + 1 < block.length || b + 1 < blocks.length;
      if (WEAK_PAGE_MARK.test(line) && prev && hasNext && !endsSentence(prev) && !isListLine(prev)) {
        // Only a page break can leave a number alone on its line mid-sentence.
        if (block.length === 1 && out.length && b + 1 < blocks.length) {
          const last = out[out.length - 1];
          const following = blocks[b + 1];
          const wide = Math.max(...last.map(displayWidth));
          if (shouldJoinLines(last.at(-1), following[0], wide)) {
            last.push(...following);
            b += 1;
          }
        }
        continue;
      }
      lines.push(line);
    }
    if (lines.length) out.push(lines);
  }
  return out;
}

/**
 * Split raw pasted text into paragraphs.
 *
 * Keeps the text as it was typed — no rewriting, no summarising. The only
 * shape changes are: blank lines separate paragraphs, list markers start a
 * new paragraph, hard-wrapped lines inside a paragraph are joined again, and
 * page numbers that a PDF left in the middle of a sentence are dropped.
 */
export function toParagraphs(raw) {
  const text = normalize(raw);
  if (!text.trim()) return [];

  let blocks = dropPageNumbers(splitBlocks(text));
  if (looksDoubleSpaced(blocks)) blocks = [blocks.flat()];

  const paragraphs = [];
  for (const lines of blocks) {
    const blockWidth = Math.max(...lines.map(displayWidth));
    let current = "";
    let lastLine = "";
    for (const line of lines) {
      if (!current) {
        current = line;
      } else if (
        (isListLine(line) && !koreanLetterContinues(current, lastLine, line, blockWidth)) ||
        !shouldJoinLines(lastLine, line, blockWidth, true)
      ) {
        paragraphs.push(current);
        current = line;
      } else if (hyphenBreak(current, line)) {
        current = joinHyphen(current, line);
      } else {
        current = `${current} ${line}`;
      }
      lastLine = line;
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
  // "3 p.m. The bus" ends a sentence; "12:00 p.m. KST까지" and "5 p.m. (KST)" do not.
  if (END_ABBREVIATIONS.test(piece)) return /^\s*[A-Z]/.test(rest) && !TIME_ZONE_AFTER.test(rest);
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

// Only the end of a candidate sentence decides whether its period is a full
// stop ("Mr." · "U.S." · "3.14"), so the checks look at a short window. Testing
// the whole text before every period was quadratic: a 140,000-character
// paragraph full of "e.g." froze the page for about nine seconds.
const WINDOW = 48;

// Longest sentence the reader treats as one step (see splitLong).
export const MAX_SENTENCE = 280;

function tailOf(text, start, end) {
  if (end - start <= WINDOW) return text.slice(start, end).trim();
  const tail = text.slice(end - WINDOW, end);
  // Drop the partial word at the front of the window, keep a leading space so
  // "(?:^|\s)abbr\.$" still means "a word that starts here".
  const space = tail.search(/\s/);
  return space === -1 ? tail : tail.slice(space);
}

/**
 * Turn one paragraph into sentences (Korean and English aware).
 *
 * A "sentence" longer than `maxLength` characters (a PDF with no punctuation,
 * a 600-character legal clause) is cut again at a clause mark or a space, so
 * the voice, the ruler and previous/next always move in readable steps.
 *
 * @returns {string[]}
 */
export function toSentences(paragraph, { maxLength = MAX_SENTENCE } = {}) {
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

    if (ch === "." || ch === "．") {
      const piece = tailOf(text, start, end);
      const rest = text.slice(end, end + WINDOW);
      if (piece && !dotEndsSentence(piece, rest, start === 0 && end - start <= WINDOW)) {
        i = end;
        continue;
      }
    }

    // Keep a closing quote or bracket with the sentence it closes.
    let stop = end;
    while (stop < text.length && CLOSERS.includes(text[stop])) stop += 1;

    // A quoted question or exclamation that runs straight into Korean is part
    // of the sentence around it: "Why study abroad?"라는 질문 · "정말?"이라고.
    if (stop < text.length && HANGUL_LETTER.test(text[stop])) {
      i = stop;
      continue;
    }

    const sentence = text.slice(start, stop).trim();
    if (sentence) pushSentence(sentences, sentence, maxLength);

    start = stop;
    while (start < text.length && text[start] === " ") start += 1;
    i = start;
  }

  const tail = text.slice(start).trim();
  if (tail) pushSentence(sentences, tail, maxLength);
  return sentences;
}

// A bare note in brackets after a sentence, "(5점)" or "(p. 12)", belongs to
// that sentence rather than standing alone as one.
const TRAILING_NOTE = /^[(\[（［][^()\[\]（）［］]{1,14}[)\]）］][.。]?$/;

function pushSentence(list, sentence, maxLength) {
  if (list.length && TRAILING_NOTE.test(sentence)) {
    const last = list.pop();
    list.push(...splitLong(`${last} ${sentence}`, maxLength));
    return;
  }
  list.push(...splitLong(sentence, maxLength));
}

/**
 * Cut an over-long sentence into parts at clause punctuation, or failing that
 * at the last space before the limit. Only ever cuts at a space, so the parts
 * joined with one space give back the sentence exactly. A run with no space at
 * all (a long URL) is left whole rather than broken inside a word.
 */
export function splitLong(sentence, maxLength = MAX_SENTENCE) {
  const limit = Math.max(40, Number(maxLength) || MAX_SENTENCE);
  const parts = [];
  let rest = sentence;
  while (rest.length > limit) {
    const floor = Math.floor(limit * 0.45);
    let cut = -1;
    for (let k = Math.min(limit, rest.length - 1); k > floor; k -= 1) {
      if (rest[k] === " " && CLAUSE_PUNCT.includes(rest[k - 1])) {
        cut = k;
        break;
      }
    }
    if (cut < 0) cut = rest.lastIndexOf(" ", limit);
    if (cut <= floor) cut = rest.indexOf(" ", limit);
    if (cut <= 0) break;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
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
 * Language runs inside one sentence: "The word 수행평가 means…" is English,
 * Korean, English. Digits, spaces and punctuation belong to the run around
 * them; a run boundary between two words falls after the space, so each run
 * reads as whole words. Used for the `lang` attribute a screen reader needs and
 * for speaking a Korean word inside an English sentence with a Korean voice.
 *
 * @returns {{start:number, end:number, lang:"ko"|"en"}[]}
 */
export function langRuns(text, fallback = "en") {
  const value = String(text ?? "");
  const runs = [];
  let lastStrongEnd = 0; // end of the last Hangul/Latin character seen
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    const lang = HANGUL.test(ch) ? "ko" : LATIN.test(ch) ? "en" : null;
    if (!lang) continue;
    const current = runs[runs.length - 1];
    if (!current) {
      runs.push({ start: 0, end: i + 1, lang });
    } else if (current.lang === lang) {
      current.end = i + 1;
    } else {
      // Switch scripts. The neutral gap goes to the earlier run up to and
      // including its last space, so "word 수행" splits as "word " | "수행".
      const gap = value.slice(lastStrongEnd, i);
      const space = gap.lastIndexOf(" ");
      const boundary = space === -1 ? i : lastStrongEnd + space + 1;
      current.end = boundary;
      runs.push({ start: boundary, end: i + 1, lang });
    }
    lastStrongEnd = i + 1;
  }
  if (!runs.length) return value.length ? [{ start: 0, end: value.length, lang: fallback }] : [];
  runs[runs.length - 1].end = value.length;
  return runs;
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
        runs: langRuns(sentence, lang),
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
