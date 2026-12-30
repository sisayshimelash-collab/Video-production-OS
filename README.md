# Visay (video-production-os)

**Paste a script or a topic. Download a finished video.**

Visay is a zero-config faceless-YouTube video generator. It finds the visuals, records the voice, adds captions,
music and sound design, and writes the title, description, tags and thumbnail. It runs on your own machine, is free
for personal use, and works across niches without setup. The niche option still exists but is optional. Uploading to
YouTube is out of scope.

- **Server:** Node 20, Express, MySQL 8, FFmpeg, headless Chrome (`server/`)
- **Client:** React 19, Vite, Tailwind v4 (`client/`)
- **More docs:** [`docs/`](docs/), starting with [STATUS](docs/STATUS.md) and [ROADMAP](docs/ROADMAP.md)

## Contents

1. [Quick start](#quick-start)
2. [How a video is made](#how-a-video-is-made)
3. [Using it](#using-it)
4. [Edit styles](#edit-styles)
5. [Editing features in detail](#editing-features-in-detail)
6. [Video modes](#video-modes)
7. [API overview](#api-overview)
8. [Configuration](#configuration)
9. [Repository layout](#repository-layout)
10. [Tests](#tests)
11. [Troubleshooting](#troubleshooting)
12. [Extending it](#extending-it)
13. [Project status](#project-status)

## Quick start

```bash
# 1. dependencies
cd server && npm install
cd ../client && npm install

# 2. config
cp server/.env.example server/.env   # then edit it; see docs/CONFIGURATION.md
#    at minimum: MYSQL_*, JWT_SECRET, VPOS_GEMINI_API_KEY, VPOS_PEXELS_API_KEY,
#    and VPOS_TTS_PROVIDER=edge-tts (or fish-audio). The default, `mock`, renders SILENT video.

# 3. database (MySQL 8 must be running and reachable with the MYSQL_* settings)
cd server && npm run db:setup

# 4. run
cd server && npm run dev             # API on http://localhost:3001
cd client && npm run dev             # UI on  http://localhost:5173 (proxies /api to :3001)
```

Open the UI, register an account, paste a script, press generate.

**Needs on the machine**

| Tool | Why |
| --- | --- |
| Node 20+ | server and client |
| MySQL 8 | users, jobs, library |
| FFmpeg 6+ with `libx264` and `libvpx-vp9` | all rendering; VP9 is needed for transparent cards |
| Chrome or Chromium | records the animated cards and the "show the source" web pages (`VPOS_CHROME_PATH` if not on `PATH`) |
| Python 3 + `pip install edge-tts` | only for the Edge TTS voices. On Linux/macOS set `VPOS_EDGE_TTS_PYTHON=python3`; the default is `python` |
| A TrueType sans-serif font | captions and cards. Looked up at the usual Windows, macOS and Linux paths (Arial, DejaVu Sans, Liberation Sans, FreeSans); override with `VPOS_FONT_REGULAR` / `VPOS_FONT_BOLD` |

**Keys.** Nothing is hard-required to start, but quality depends on them:

- `VPOS_GEMINI_API_KEY` — scene analysis, directing, match scoring, AI cards, metadata and topic→script. Without it
  the parser skips enrichment and the other stages fall back to weaker heuristics.
- `VPOS_PEXELS_API_KEY` (and optionally `VPOS_PIXABAY_API_KEY`) — stock video. `VPOS_UNSPLASH_ACCESS_KEY` adds stock
  photos. Without any, scenes fall back to Wikimedia images and generated motion cards.
- `FISH_API_KEY` — only if you pick the Fish Audio voices.

Details: [docs/CONFIGURATION.md](docs/CONFIGURATION.md). Server sizing: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## How a video is made

```
script ──► parse ──► voice ──► visuals ──► edit plan ──► render ──► video + metadata
```

| Stage | What happens |
| --- | --- |
| **Parse** | The script is split into scenes. A leading `# Heading` becomes the title and is not narrated. Very short paragraphs merge so no scene is a 1.5-second fragment. Gemini adds keywords, entities and intent per scene, and a creative brief (genre, tone, audience, pace, form) is written. |
| **Voice** | Per-scene speech from **Edge TTS** (Microsoft, free, no key) or **Fish Audio** (`FISH_API_KEY`, default model `s2.1-pro-free`, five built-in voices plus your own custom voices). The measured narration length drives every later cut: this is **audio-first** rendering. ElevenLabs and OpenAI providers also exist in the code and can be set with `VPOS_TTS_PROVIDER`, but the UI does not offer them. |
| **Visuals** | A director chooses a source per scene: stock video (Pexels, then Pixabay), photos (Wikimedia Commons first, then Pexels, Pixabay, Unsplash), charts (QuickChart), recordings of Wikipedia or public web articles ("show the source"), or an animated motion card. Jobs whose niche selects AI visuals use generated images (Pollinations, free, or Cloudflare Workers AI). A match score re-picks scenes whose visual does not fit the line. |
| **Edit plan** | One edit style per video sets the cut rhythm, transitions, effects, camera moves, look, sound and card budget. Everything random is seeded from the script text, so a re-render is identical. |
| **Cards** | Chrome renders animated cards as transparent video: 3D photo, stat and title cards, explainer cards, data cards and a closing card. Gemini can write a small JSON spec for a data card; it never writes code. |
| **Render** | FFmpeg renders each shot, joins shots with transitions, applies the look and any card, burns in captions, concatenates scenes, then mixes background music (if your music library has a track), sound design and an end hold. |
| **Metadata** | Title, description, tags and thumbnail are produced with the video. |

**Music** comes from a library you upload (Settings → Music Library). No tracks are bundled; with an empty library the
video renders without background music.

## Using it

The dashboard has eight tabs:

| Tab | What it does |
| --- | --- |
| **Create** | Paste a script, or use *Topic to script* (Gemini writes one, `POST /api/scripts/generate`). Auto mode picks the edit style, voice and visuals; you can override the video mode, editing style, voice provider (Edge TTS or Fish Audio) and match strictness. In Auto, the Video Mode dropdown is honoured once you change it. Shows progress, then preview, download and a publish kit (title, description, tags, thumbnail). |
| **Batch** | Queue several scripts; they run one after another (`VPOS_BATCH_CONCURRENCY`) with retries. |
| **Custom** | Build a video from your own uploaded scenes. |
| **Ideas** | Content library: store video ideas and scripts per niche and generate videos from them. |
| **Library** | Finished videos per user. |
| **Assets** | Browse and delete the cached files and per-entity image caches. |
| **Niches** | Optional channel presets: voice and music pools, prompts, AI-visual settings. |
| **Settings** | Voice management (including custom Fish voices) and the music library. |

**Scene swap.** On a finished job, open a scene, pick an alternative visual or a motion card, and only that scene is
re-rendered (the other scene clips are reused; `VPOS_KEEP_CLIPS`).

Jobs, videos and settings are isolated per user (JWT access and refresh tokens).

## Edit styles

The editing-style buttons map to these ids. **Auto** picks one from the script: how-to or explainer form → Explainer;
motivational or opinion form, the motivation preset, or fast pace → Kinetic; slow pace → Calm; otherwise Punchy.
Cinematic is only used when you choose it: the code also tests for `travel` and `nature` presets, but the brief has
no such presets (they are `general`, `finance`, `history`, `science`, `tech`, `true_crime`, `motivation`, `health`).

| Style (UI label) | Feel | Shots | Transitions | Effects | Cards | Camera moves |
| --- | --- | --- | --- | --- | --- | --- |
| **Punchy** (`documentary`) | YouTube documentary, quick cuts | short, hook burst | mostly hard cuts, some punchy | punch-ins, some shake/flash | up to 3 explainer cards | 30% of shots, gentle |
| **Kinetic** (`kinetic`) | Shorts/TikTok energy | very short | frequent punchy transitions | many punch-ins, shake, flash | up to 2, plenty of 3D | 45%, stronger |
| **Cinematic** (`cinematic`) | slow and soft | long | soft fades | few effects, grain | 1 card | 55%, slow and subtle |
| **Explainer** (`explainer`) | the animated cards carry the picture | calm, longer | soft | minimal | up to 8, scaled by video length | 20% |
| **Calm** (`calm`) | relaxed narration | longest | soft fades only | almost none | 3 | 25%, subtle |

Styles are plain data in [`edit-style.js`](server/src/services/editing/edit-style.js). Each also picks the caption
style (`impact` or `classic`) and the sound-design level.

## Editing features in detail

**Cutting and transitions.** Scenes are split into timed shots. Transitions are chosen per boundary from the style's
mix of hard cuts, soft fades and punchy transitions (zoom, wipe, slide, circle, radial). A transition is never
shorter than 0.07 s, because FFmpeg's `xfade` silently truncates a join at about one frame.

**In-shot effects.** Punch-in (fast zoom that eases out), shake, flash, and **camera moves** on stock video: push in,
pull out, pan left or right, tilt up or down, and a slight roll. A shot never gets both a punch-in and a camera move.
Still photos already get their own eased Ken Burns motion.

**Looks.** One colour treatment per script so every scene matches: `teal_orange`, `warm`, `cool`, `faded_film`,
`bleach`, `mono_tint`, `vhs`, `glow`, `grain`, `vignette`. Each edit style picks from a short list that suits it.
Looks touch stock footage only; cards, source screenshots and generated images keep their own colours. Set
`VPOS_LOOK=none` to disable or a look id to force one.

**Cards.** HTML pages animated frame by frame in headless Chrome and laid over footage that is dimmed and softened.

- 3D photo card, stat card (counting number) and kinetic title card on key lines
- Explainer set: search box, people grid, checklist, strike-through comparison, numbered steps, closing card
- **AI data cards**, eight kinds: big number, bars, line, ring, timeline, before/after, icon row, flow. Rule-based
  cards win; the model fills the remaining slots with a validated JSON spec.
- Headlines are limited to words the narration actually says; picture-description words such as "abstract" or
  "graphics" are filtered out.
- Dimming adapts to the footage: bright footage gets the full dim, near-black footage gets none.

**Captions.** Burned in with ASS. Two styles: `impact` (big phrases of up to 3 words and 22 characters, 15 in
portrait) and `classic` (up to 7 words and 36 characters). Phrase breaks are chosen per sentence so a phrase does not
end on a lead-in word such as "the", "of" or "to"; sentence ends always break and commas are preferred cut points.
**Word timing is currently estimated** from text length for every provider. Edge TTS does produce real word timings,
but they are not yet passed on to the captions (see [docs/STATUS.md](docs/STATUS.md)).

**Sound design.** Whooshes on transitions, hits on flashes and 3D numbers, ticks on fast cuts and kinetic titles, and
a closing thud, all synthesized (no sample files). Level and share per style; disable with `VPOS_SFX=false`.

**Cohesion.** Stock clips are brightness-matched to a common level (capped at ±0.07). The last picture holds for 0.6 s
after the final word.

## Video modes

`documentary`, `short` (vertical 1080×1920), `podcast`, `slideshow`, `explainer`, `timeline` and `nostalgia`, defined
in [`modes.config.js`](server/src/config/modes.config.js). Landscape renders at 1920×1080, portrait at 1080×1920,
30 fps by default.

## API overview

All routes are under `/api`. Every route file except the register/login/refresh/logout/check endpoints requires a
bearer token. `/api/storage` serves generated files as static content **without** authentication.

| Route | Purpose |
| --- | --- |
| `POST /auth/register`, `/login`, `/refresh`, `/logout`; `GET /auth/me` | accounts and tokens |
| `POST /jobs` | start a job: `{ script, auto, videoMode, editStyle, … }` |
| `GET /jobs`, `GET /jobs/:id` | list jobs; status, scenes and progress |
| `GET /jobs/:id/video`, `/thumbnail` | download the result |
| `GET /jobs/:id/scenes/:index/alternatives`, `POST …/swap` | replace a scene's visual |
| `PATCH /jobs/:id/keywords` | edit keywords and re-run |
| `POST /scripts/generate` | topic → script plus title, description, tags (rate limited) |
| `POST /batches`, `GET /batches/:id`, `…/cancel`, `…/items/:index/retry` | batch queue |
| `/videos`, `/assets`, `/niches`, `/voices`, `/voice-pool`, `/music`, `/music-pool`, `/pillars`, `/content`, `/custom-scenes` | library and content management |

Job states: `CREATED → PARSING → GENERATING_VOICE → FETCHING_ASSETS → RENDERING → COMPLETE`, plus `FAILED`
(retryable) and `CANCELLED`. The manual path adds a `KEYWORD_REVIEW` pause after parsing; zero-config jobs skip it.

## Configuration

Everything is an environment variable read in [`server/src/config/index.js`](server/src/config/index.js); the full
list with explanations is in [docs/CONFIGURATION.md](docs/CONFIGURATION.md). The ones you will touch most:

| Variable | Default | Effect |
| --- | --- | --- |
| `VPOS_GEMINI_API_KEY` | none | AI stages; weaker heuristics without it |
| `VPOS_PEXELS_API_KEY` | none | stock video |
| `JWT_SECRET` | insecure default | **change this** |
| `VPOS_TTS_PROVIDER` | `mock` (silent audio) | `edge-tts`, `fish-audio` (UI) or `elevenlabs`, `openai`; a job's own choice wins |
| `FISH_API_KEY` | none | needed for Fish Audio |
| `VPOS_LOOK` | `auto` | `none` or a look id |
| `VPOS_CAM_MOVES` | `true` | camera moves on stock video |
| `VPOS_AI_CARDS` | `true` | AI data cards |
| `VPOS_MOTION_MAX` | `10` | cards per video, upper bound |
| `VPOS_SFX` | `true` | sound design |
| `VPOS_END_HOLD` | `0.6` | seconds held after the last word |
| `VPOS_BATCH_CONCURRENCY` | `1` | parallel batch jobs; keep small, rendering is CPU-heavy |

## Repository layout

```
client/                   React app
  src/features/           job form, library, batch, scenes, preview, voices, music, settings, niches…
  src/pages/              landing, login, register, dashboard (the eight tabs)
server/
  server.js               entry point
  src/app.js              Express app and route mounting
  src/api/routes/         HTTP routes
  src/jobs/pipeline.js    the job state machine
  src/services/
    parser/               script → scenes, Gemini enrichment
    brief/ profile/ narrative/   understanding the script
    director/             visual strategy per scene, grounded headlines
    resource/ sources/ entity/   finding, ranking and recording visuals
    shots/                scene → timed shots
    editing/              edit styles, shot effects, camera moves, looks
    motion/               Chrome-rendered cards and their templates
    video/                FFmpeg rendering, grading, text and stat renderers
    captions/             phrase chunking and burn-in
    audio/ music/ tts/ voice/    sound design, music, speech
    scriptwriter/ quotes/ timeline/ image-gen/ batch/ swap/ auth/ metadata/ thumbnail/
  src/db/, migrations/    MySQL schema and migrations
  storage/                generated jobs and exports (git-ignored; never commit)
docs/                     status, architecture, configuration, deployment, roadmap, changelog
```

A fuller service map is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

```bash
cd server
npm test                                 # whole suite, runs in band
npx jest src/services/editing            # one area
npx jest src/services/video/shots-render.test.js --testTimeout=240000
```

- Many tests run real FFmpeg and headless Chrome. On a loaded machine give them `--testTimeout=240000` or more.
- Card tests spawn the recorder as a separate process (`puppeteer-core` is ESM-only).
- Last full run (2026-12-29): 67 suites, 761 tests, **732 passed, 29 failed in 8 suites**: `parser/gemini`,
  `entity-detector` (×2), `resource-caching`, `resource.service`, `pipeline-error-handling`, `wikimedia` (×2). Details
  in [docs/STATUS.md](docs/STATUS.md).

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| Cards or "show the source" shots never appear | Chrome not found. Set `VPOS_CHROME_PATH` (for example `/usr/bin/google-chrome`). |
| Render fails creating a card overlay | FFmpeg lacks `libvpx-vp9`. Check with `ffmpeg -encoders \| grep vp9`. |
| The video has no voice | `VPOS_TTS_PROVIDER` is still `mock` (the default and the value in `.env.example`), which writes silent audio. |
| Edge TTS errors | `edge-tts` is not installed for the Python in `VPOS_EDGE_TTS_PYTHON`. The default is `python`; on Linux/macOS set `python3`. |
| Fish Audio errors at startup | `VPOS_TTS_PROVIDER=fish-audio` with no `FISH_API_KEY` stops the server on purpose. |
| Few or no stock clips | No `VPOS_PEXELS_API_KEY` / `VPOS_PIXABAY_API_KEY`, or no network. Scenes fall back to Wikimedia images and motion cards. |
| No background music | The music library is empty; upload tracks in Settings → Music Library. |
| Directing and cards look generic | Missing or wrong Gemini key. The key name is `VPOS_GEMINI_API_KEY`; plain `GEMINI_API_KEY` is only read by the entity detector and the Gemini image provider. |
| Tests time out | Loaded machine. Raise `--testTimeout`. |
| A scene is slightly off black | Near-black footage is intentionally not dimmed further; see adaptive dim. |
| Login works then breaks after restart | `JWT_SECRET` changed between runs. |

## Extending it

- **New edit style:** add an entry in [`edit-style.js`](server/src/services/editing/edit-style.js) (plain numbers and
  lists), add its look list in [`looks.js`](server/src/services/editing/looks.js) and a button in
  `client/src/features/job/JobForm.jsx`.
- **New look:** add one filter-chain function to `LOOKS` in `looks.js`, then list it under the styles it suits. The
  looks test renders every look through real FFmpeg.
- **New camera move:** add a case to `camFilter` and the name to `CAM_MOVES` in
  [`shot-effects.js`](server/src/services/editing/shot-effects.js).
- **New data card kind:** add a builder to [`viz-templates.js`](server/src/services/motion/viz-templates.js), list it
  in `KINDS`, and the recorder test will cover it (transparent, content present, clear of the caption zone).
- **New visual source:** add a provider under `services/resource/providers/` and call it from
  `resource.service.js` (video candidates, image candidates).
- **New voice provider:** add `services/tts/providers/<name>.provider.js` exposing `generateAudio`, register it in
  `loadProvider` in `tts.service.js`, and add the name to `VALID_TTS_PROVIDERS` in `config/index.js`. To show it in
  the UI, add it to `TTS_PROVIDERS` in `JobForm.jsx` and the voice catalog.

Keep new behaviour behind a flag in `config/index.js`, deterministic (seeded by the script), and non-fatal: a failed
effect must leave the clip exactly as it was.

## Project status

Working today: the full zero-config pipeline, five edit styles, cards, camera moves, looks, sound design, batch
queue, scene swap and multi-user auth. Known gaps: weak stock matches on abstract lines, repeated look-alike footage,
caption timings that are always estimated, no bundled music, no Docker setup, and eight failing legacy suites. The honest list, including what has and
has not been verified, is in [docs/STATUS.md](docs/STATUS.md); planned work is in [docs/ROADMAP.md](docs/ROADMAP.md);
history is in [docs/CHANGELOG.md](docs/CHANGELOG.md).

## License and use

Personal-use project. Generated media and job state live in `server/storage/` and are not committed. Stock and
Wikimedia images carry their own licenses; credits for cited quotes and recorded sources are appended to the video
description.
