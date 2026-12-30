# Architecture

## Job pipeline (`server/src/jobs/pipeline.js`)

`CREATED → PARSING → GENERATING_VOICE → FETCHING_ASSETS → RENDERING → COMPLETE`, plus `FAILED` (retryable) and
`CANCELLED`; the manual path adds `KEYWORD_REVIEW` after parsing.

1. **Parse** (`services/parser`): paragraph/marker split into scenes; a leading `# Heading` becomes the title;
   blocks under 6 words merge. Gemini enriches scenes (keywords, entities, intent). `services/brief` and
   `services/profile` produce the creative brief and script profile.
2. **Voice** (`services/tts`, `services/voice`): per-scene audio from the job's provider (Edge TTS or Fish Audio in the
   UI; `mock`, ElevenLabs and OpenAI in code). Its measured length (`actualDuration`) is the source of truth for
   everything after. Edge TTS also yields word timings (`audioTimings`), which nothing consumes yet.
3. **Assets** (`services/resource/resource.service.js → fetchAllSceneAssets`), in order:
   director → vision check → shot visuals → source shots (web/article recordings) → match review →
   edit-style pass (`planShotEffects`, looks) → AI card specs (`planCardSpecs`) → motion pass (Chrome cards).
4. **Render** (`services/video/video.service.js`): per scene, shots are rendered, joined with `xfade`, given a look,
   overlaid with a card, captioned; scenes are concatenated; music, sound design and end hold are mixed in.
5. **Metadata** (`services/metadata`, `services/thumbnail`): title, description, tags, thumbnail.

## Service map (`server/src/services/`)

| Folder | Role |
| --- | --- |
| `parser` | Script to scenes; Gemini enrichment; keyword hygiene |
| `brief`, `profile`, `narrative` | Understanding the script: genre, tone, pace, form, structure |
| `director` | Chooses the visual strategy per scene; grounded headline text |
| `resource`, `sources`, `entity` | Finding and ranking assets (Pexels, Pixabay, Unsplash, Wikimedia, QuickChart); Wikipedia/web "show the source" recordings; entity detection and caching |
| `shots` | Splits a scene into timed shots |
| `editing` | Edit styles, shot effects (transitions, punch, shake, flash, **camera moves**), **looks**, per-script seed |
| `motion` | Chrome-rendered cards: templates, explainer plan, AI card specs, viz templates, recorder |
| `video` | FFmpeg rendering, grading (luma match, adaptive dim, end hold, look), text/stat renderers |
| `captions` | Phrase chunking and burned-in word-timed captions |
| `audio`, `music` | Sound design synthesis; music selection and mixing |
| `tts`, `voice` | Speech providers, voice catalog and assignment |
| `image-gen` | Generated imagery for AI-visual niches (Pollinations, Cloudflare Workers AI, Gemini image) |
| `scriptwriter`, `quotes`, `timeline` | Topic to script; cited-quote detection and credits; the shared scene-timeline document |
| `metadata`, `thumbnail` | Title/description/tags/chapters (Gemini with an offline fallback); FFmpeg-only 1280x720 thumbnail |
| `batch`, `swap`, `auth` | Queue, scene replacement (re-renders one scene), users |

## Edit styles (`services/editing/edit-style.js`)

Each style is plain data: shot length scale, hook burst, transition mix, effect shares, camera-move share/amount,
3D share, explainer-card budget, sound levels, caption style. `resolveStyle` honours an explicit choice, otherwise
infers from the script (form `how_to`/`explainer` → Explainer; motivational/opinion form, the `motivation` preset
or fast pace → Kinetic; slow pace → Calm; else Documentary). The `travel`/`nature` → Cinematic rule exists but cannot
fire with the current brief presets. All randomness is a hash of a per-script seed, so re-renders repeat.

## Cards (`services/motion`)

Cards are HTML pages animated by `window.__vpFrame(p)`, recorded frame by frame in headless Chrome. Overlay cards
are transparent VP9 and are composited over dimmed footage. Rule-based plans win; the AI fills leftover slots with a
JSON spec (`card-spec.js`) rendered by `viz-templates.js`. Nothing the model returns is executed as code.

## Rendering rules worth remembering

- An `xfade` shorter than ~1 frame truncates the join: transitions never go below 0.07 s.
- Overlay output is trimmed to the base picture length so audio sync is never touched.
- Looks and grading touch stock footage only; cards, screenshots and generated images keep their own colour.
- Captions are burned after the look and before the final concat.
