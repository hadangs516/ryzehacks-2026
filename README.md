# Clearline — a reading companion that adapts to the reader

**Ryze Hacks 2026 · Theme: Accessible Education · Solo entry (한지유 / @hadangs516)**
Ryze Submission ID: **RYZE-5KFVS8** · Live demo: https://hadangs516.github.io/ryzehacks-2026/

> Status: **scaffold**. The project is being built during the hackathon window
> (Dec 10 – Dec 17, 2026). Features listed under "Planned" are not implemented yet.

## The problem

A lot of school work is still text on a screen: textbook PDFs, worksheet scans,
class notices, past exam explanations. For students with dyslexia, low vision,
attention difficulties or Irlen-type light sensitivity, that text is often the
barrier — not the subject. Browser zoom and a system font size help a little,
but they do not change spacing, line length, paragraph density, background
contrast or slow the reader down. Assistive tools that do exist are usually paid
extensions, English-only, or tied to a specific school platform.

## The idea

Paste (or later drop) any text into Clearline and read it in a view built around
the reader instead of around the document:

- **Readable typography** — adjustable font size, letter spacing, word spacing,
  line height and line width, with accessible typefaces and a cream/soft
  background that avoids pure-white glare.
- **Text chunking** — long paragraphs split into short lines or sentence chunks,
  with optional numbering and a visible paragraph rhythm.
- **Colour overlay** — a tinted layer with adjustable opacity for readers who are
  sensitive to high-contrast black on white.
- **Focus tools** — a reading ruler/mask that dims everything except the line
  being read, plus a "one line at a time" mode.
- **Read aloud** — the browser's built-in speech synthesis (Web Speech API) reads
  the text at an adjustable rate, highlighting the sentence/word being spoken so
  the reader can follow along. No API key, no per-word cost, no audio upload.
- **Yours, and offline** — settings persist locally, the app installs as an
  offline PWA, and text never leaves the device. Nothing is sent to a server.

Cost of all of the above: **0**. No paid API, no cloud service — every feature
runs in the browser, on low-spec Android phones as well as desktops.

## Who it helps

Students who already know the material but lose it in the layout: dyslexia and
low vision, ADHD/attention difficulties, visual stress, Korean learners reading
long English passages, and any student reading on a small screen late at night.
The same controls also help teachers and parents produce a readable version of a
worksheet in one paste.

## Planned build schedule (hackathon window)

| Day | Work |
| --- | --- |
| Dec 10 | Registration, repository, scaffold (this commit) |
| Dec 12–13 | Core reading view: typography controls, chunking, overlay, focus ruler |
| Dec 14 | Read-aloud with sentence/word highlighting, keyboard and screen-reader pass |
| Dec 15–16 | Cross-AI judge review and fixes, screenshots, 2–3 minute demo video |
| Dec 17 | Devpost submission |

## Repository layout

```
index.html            app shell (input panel + reading view + controls)
css/app.css           design tokens, reading typography, focus ruler, overlay
js/app.js             bootstrap: wires controls to settings and renders text
js/settings.js        reading preferences (persisted in localStorage)
js/text.js            text → paragraphs/sentences/chunks (planned)
js/speech.js          Web Speech API read-aloud (planned)
manifest.webmanifest  installable PWA metadata
sw.js                 offline cache (app shell only for now)
icons/icon.svg        placeholder icon
```

Run it locally with any static server, for example:

```
python3 -m http.server 8080
# then open http://localhost:8080
```

There is no build step and no dependency — plain HTML, CSS and JavaScript.

## Accessibility commitments

- Everything works from the keyboard; visible focus states are part of the design.
- Semantic landmarks and headings, live regions for read-aloud state.
- Respects `prefers-reduced-motion` and `prefers-color-scheme`.
- All controls have text labels, not icon-only buttons.
- No tracking, no analytics, no accounts, no text sent anywhere.

## Built with

Vanilla HTML/CSS/JavaScript · Web Speech API (browser built-in) · Service Worker
+ Web App Manifest (offline PWA) · GitHub Pages for hosting.

## Tools and AI use (to be finalised for the Devpost submission)

The scaffold was written with an AI coding assistant (Pickle / GPT-class model),
reviewed and committed by the entrant. The full list of tools, APIs and AI models
used will be recorded here and in the Devpost submission before the deadline.

## License

To be decided before submission.
