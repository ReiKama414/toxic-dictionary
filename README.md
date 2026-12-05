# 嘴替 Retort

**English** · [繁體中文](./README.zh-TW.md)

> A **clean multilingual comeback library**: search sharp replies without swear words, copy them, and keep favourites in this browser.

<p align="center">
  <a href="https://github.com/ReiKama414/toxic-dictionary">Star</a>
  ·
  <a href="https://reikama414.github.io/toxic-dictionary/">Demo</a>
  ·
  <a href="https://reikama414.vercel.app/">Portfolio</a>
  ·
  <a href="#quick-start">Quick start</a>
  ·
  <a href="#license">License</a>
</p>

---

## Why

You want a retort that lands, not a slur that gets you banned. This app keeps a large phrase bank with tones, tags, and translations so you can find something usable and copy it in one click.

---

## Highlights

- **Large phrase bank** — Canonical lines plus variants across life, work, games, and more
- **Multilingual** — Traditional Chinese base, with Japanese, Korean, English, Thai, Vietnamese, Indonesian, Cantonese, and other packs as coverage grows
- **Filters that fit the moment** — Domain, tone, intensity, length, tags, and a global trailing-period toggle
- **Local favourites** — Favourites and copy habits stay in this browser via IndexedDB
- **Offline-friendly shell** — Production service worker caches the app shell and corpus data

Translations marked as draft or legacy are unverified. Treat them as drafts until a native speaker reviews them.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| App | Vite · React 18 · TypeScript |
| Search | Web Worker · custom index · Fuse-style fuzzy fallback |
| Storage | IndexedDB (`idb-keyval`) · `localStorage` settings |
| Corpus | `.td` modules · TSV i18n · OpenCC for zh-Hans |
| Deploy | Static `dist/` · GitHub Pages |

There is no account, API key, or server-side database. The site is static files plus browser storage.

---

## Quick start

Node.js 20+ and npm.

```bash
npm ci
npm run corpus
npm run dev
```

Open [localhost:5173](http://localhost:5173/).

| Command | Purpose |
| --- | --- |
| `npm ci` | Install from the lockfile |
| `npm run corpus` | Build `public/data` from `corpus/` |
| `npm run dev` | Vite dev server on port 5173 |
| `npm run build` | Corpus + TypeScript + production bundle to `dist/` |
| `npm run preview` | Preview the production build |
| `npm run qa` | Corpus build with verbose QA |
| `npm run test:e2e` | Playwright checks |

For GitHub Pages project sites, build with `VITE_BASE=/toxic-dictionary/`.

---

## Usage

| Action | Behavior |
| --- | --- |
| Search | Type Chinese, Japanese, English, or tags. `/` focuses the box |
| Filters | Occasion, tone, heat, length, tags, favourites |
| Copy | One click on a line or variant. `Enter` copies the focused line |
| Period | Global strip / keep trailing `。` / `.` for display and copy |
| Detail | Open a card for variants, languages, notes, and related lines |
| Layout | List, compact, duo, or grid |

Keyboard help is on `?` on desktop.

---

## Project structure

```
toxic-dictionary/
├── corpus/              # Authored modules, i18n TSV, config, QA reports
├── public/data/         # Built runtime JSON (from npm run corpus)
├── scripts/             # Corpus build and migration
├── src/                 # React app, worker, styles
├── LICENSE
├── README.md
└── README.zh-TW.md
```

| Path | Role |
| --- | --- |
| `corpus/modules/` | Phrase modules (`.td`) |
| `corpus/i18n/` | Per-language TSV overlays |
| `scripts/build-corpus.mjs` | Validate, derive zh-Hans, write `public/data` |
| `src/search.worker.ts` | Offline search index |
| `src/App.tsx` | Shell, filters, keyboard |

---

## Third-party code

Dependencies in `package.json` stay under their own licenses. This repository does not relicense them. jf open 粉圓 / Huninn is loaded from Google Fonts under its own OFL terms.

---

## Links

| | |
| --- | --- |
| Repository | [toxic-dictionary](https://github.com/ReiKama414/toxic-dictionary) |
| Live demo | [GitHub Pages](https://reikama414.github.io/toxic-dictionary/) |
| Author | [ReiKama414](https://github.com/ReiKama414) |
| Portfolio | [Personal site](https://reikama414.vercel.app/) |
| Full license text | [LICENSE](./LICENSE) |

---

## License

MIT License. Copyright (c) 2026 ReiKama414.

- [GitHub](https://github.com/ReiKama414/toxic-dictionary)
- [Portfolio](https://reikama414.vercel.app/)
- [Full license text](./LICENSE)

---

<sub>嘴替 Retort · ReiKama414 · MIT</sub>
