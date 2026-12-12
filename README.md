# Clearline — a reading companion that adapts to the reader

**Ryze Hacks 2026 · Theme: Accessible Education · Solo entry (한지유 / [@hadangs516](https://github.com/hadangs516))**
Ryze Submission ID: **RYZE-5KFVS8** · Live demo: **https://hadangs516.github.io/ryzehacks-2026/**

Clearline turns any pasted text — a worksheet question, a class notice, a chapter
— into a page built around the reader instead of around the document. Every
reading aid sits in one place, works from the keyboard, runs on the browser you
already have, and costs nothing.

## The problem

A lot of school work is still text on a screen, and for many students the layout
is the barrier, not the subject. A PDF that looks fine to a teacher can be
unreadable at 11 p.m. on a phone: black text on white glass, forty characters per
line, twenty lines to a paragraph, no way to slow it down.

The tools that fix this are usually paid extensions, English-only, tied to one
school platform, or all three. Students with dyslexia, low vision, ADHD or light
sensitivity are asked to pay, sign up, and upload their homework to a server
before they can read it comfortably. In Korea, where school text mixes Hangul
and English in the same paragraph, an English-only reading aid is half a tool.

## What Clearline does

- **Reading profiles** — five one-tap setups (late-night phone, dyslexia-friendly,
  low vision, attention/ADHD, light sensitivity) instead of eight sliders. Each
  profile is the *combination* that helps, which is the part students cannot be
  expected to discover alone.
- **Typographic control** — text size, letter spacing, word spacing, line height
  and line width, with a legible-by-default typeface.
- **Colour overlay** — six tints (cream, peach, mint, lilac, blue, slate) plus
  paper white, so the page is never pure white unless the reader wants it. High
  contrast is one switch away.
- **Sentence chunking** — text is split into sentences (Korean and English, with
  abbreviation and decimal guards) and each sentence into breath-sized chunks
  that follow clause punctuation. "Chunk lines" puts one breath on each line.
- **Focus ruler** — everything but the current sentence dims, with a band that
  follows the mouse, the arrow keys, or the voice.
- **Read aloud** — the browser's own speech engine, one utterance per sentence,
  so the highlight, the ruler and the auto-scroll all follow what is being
  spoken. Korean and English sentences are read in their own language and voice
  inside the same passage.
- **Bold first letters** — the first syllable (Hangul) or first one or two
  letters (English) of each word are bolded, at two strengths, for readers who
  have trouble starting a word.
- **Yours, and offline** — settings persist locally, the app installs as an
  offline PWA, text never leaves the device, and there is no account to make.

Cost of all of the above: **0**. No paid API, no cloud service, no key.

## Who it helps

Students who already know the material but lose it in the layout: dyslexia and
low vision, ADHD and attention difficulties, visual stress and Irlen-type light
sensitivity, Korean learners reading long English passages, and anyone reading on
a small screen late at night. A teacher or parent can also make a readable
version of a worksheet in one paste.

## How it works

```
index.html            app shell: input, reading controls, reading view, speech bar
css/app.css           design tokens, reading typography, tints, focus ruler, dark mode
js/text.js            text → paragraphs → sentences → chunks (pure, tested)
js/speech.js          Web Speech API controller: queue, highlight, voices (pure, tested)
js/settings.js        reading preferences, profiles and stored-value repair (localStorage)
js/app.js             bootstrap: rendering, ruler, keyboard, read-aloud transport
tests/text.test.mjs     34 tests for segmentation, incl. a 500-document randomised test
tests/speech.test.mjs   20 tests for the speech controller
tests/settings.test.mjs  4 tests for stored-value repair
manifest.webmanifest  installable PWA metadata
sw.js                 offline cache (app shell, network-first navigation)
```

There is no build step and no dependency. Run it with any static server:

```bash
python3 -m http.server 8080   # then open http://localhost:8080
npm test                      # 58 tests, Node 20 or newer, no packages
```

### Text engine

`js/text.js` is the part that makes Korean and English behave:

- **Paragraphs** — blank lines split; list markers (`1.`, `가.`, `•`, `①`) start
  a paragraph; hard-wrapped PDF lines are joined back together, including
  hyphenated breaks (`hyphen-` + `ated` → `hyphenated`).
- **Sentences** — punctuation runs, closing quotes and brackets stay attached;
  initialisms keep their inner dots (`U.S.`, `Ph.D.`, `J.K.`); `Mr.`, `Dr.`,
  `e.g.` and decimal points do not end a sentence; `No. 5` and `Sat. Dec. 12`
  stay whole while "She said no." still ends; `p.m.` ends a sentence before a
  capital letter but not before a lower-case word; a numbering marker at the
  start of a paragraph is not a sentence either.
- **Chunks** — cut after clause punctuation and before coordinating conjunctions,
  then at word boundaries near the target length, with a shorter target for
  Korean (a Hangul syllable is about twice as wide as a Latin letter). Chunks are
  contiguous slices, so they always rejoin into the sentence exactly, and a cut
  never lands inside an emoji; the reader never rewrites a word.

### Read-aloud

One utterance per sentence, because that is what makes the sentence highlight,
the previous/next jump and the ruler-follows-voice behaviour possible — and
because Chrome cannot reliably pause one very long utterance. Each sentence gets
its own `lang` (`ko-KR` / `en-US`) and the best matching installed voice;
`boundary` events, where the browser fires them, light the current word and its
chunk.

### Accessibility

- Every control is a real labelled control; nothing is icon-only.
- The whole app works from the keyboard (Space, ← →, ↑ ↓, Enter, Esc, +, −, t, f,
  b, c, ?), with a shortcuts dialog and a skip link.
- The reading view is one focus target with a roving ruler, not a hundred tab
  stops; the current sentence is announced in a polite live region on explicit
  moves only, so speech and a screen reader do not talk over each other.
- `prefers-reduced-motion` removes smooth scrolling and transitions;
  `prefers-color-scheme` is respected; tints and high contrast keep body text far
  above WCAG AA contrast.

## Built with

Vanilla HTML/CSS/JavaScript (ES modules, no framework, no bundler) · Web Speech
API · Service Worker + Web App Manifest (offline PWA) · Node's built-in test
runner for the pure modules · GitHub Pages for hosting.

## Tools and AI use

Built during the Ryze Hacks 2026 window (Dec 10 – Dec 17, 2026). The entrant
directed the design, scope and reviews; an AI coding assistant (Pickle, GPT-class
model) wrote and revised the code with the entrant's review, and a second AI model
was asked to score the build against the judging criteria and its notes were
applied. No third-party code, template or asset is reused: every file in this
repository was written for this event. No paid API or cloud service is used at
runtime.

## License

MIT — see [LICENSE](LICENSE).
