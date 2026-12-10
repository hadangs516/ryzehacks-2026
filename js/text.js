// Text → readable structure.
//
// Scaffold status: only the paragraph split exists. Sentence chunking, soft line
// breaks and chunk numbering are the next build step (see README roadmap) and
// will live here so the reading view stays free of parsing logic.

/**
 * Split raw pasted text into paragraphs.
 * Keeps the text as it was typed (no rewriting, no summarising) — the reader
 * only changes the shape, never the words.
 */
export function toParagraphs(raw) {
  return String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}|\n(?=\s*[•·\-*]\s)/) // blank lines, plus list items
    .map((block) => block.trim())
    .filter(Boolean);
}

/**
 * Planned: turn one paragraph into sentences (Korean and English aware).
 * @returns {{ text: string }[]}
 */
export function toSentences(_paragraph) {
  // TODO(build): sentence boundary rules for Korean (다./요./까?) and English.
  return [];
}

/**
 * Planned: group sentences into short chunks that fit the current line width.
 */
export function toChunks(_sentences, _maxCharsPerChunk) {
  // TODO(build): chunk by sentence, then by clause if a sentence is too long.
  return [];
}
