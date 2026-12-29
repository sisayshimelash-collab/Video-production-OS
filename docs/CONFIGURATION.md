# Configuration

Settings are environment variables. Most are read in `server/src/config/index.js`; a few are read directly where they
are used and are listed separately below. Copy `server/.env.example` to `server/.env`. Never commit `.env`.

Defaults below are the ones in the code. Where `.env.example` differs, it is noted.

## Server, storage, database, auth

| Variable | Default | Notes |
| --- | --- | --- |
| `VPOS_PORT` | `3001` | API port |
| `VPOS_STORAGE_PATH` | `./storage` | jobs, caches, exports, music library |
| `VPOS_LOG_LEVEL` | `info` | `debug` `info` `warn` `error` (invalid value stops startup) |
| `MYSQL_HOST` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` | `localhost` / `root` / empty / `visay_db` | |
| `JWT_SECRET` | `your-secret-key-change-in-production` | change it; tokens are signed with it |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | `7d`, `30d` | |
| `NODE_ENV` | | read for environment-specific behaviour |

## Voice (TTS)

`VPOS_TTS_PROVIDER` is the server default, used when a job does not choose its own. Allowed: `mock`, `edge-tts`,
`fish-audio`, `elevenlabs`, `openai`. **The default is `mock`, which produces silent audio** (and so does
`.env.example`). The UI offers only Edge TTS and Fish Audio.

| Provider | Variables |
| --- | --- |
| `edge-tts` (free) | `VPOS_EDGE_TTS_PYTHON` (default `python`; use `python3` on Linux/macOS), `VPOS_EDGE_TTS_VOICE` (`en-US-AndrewNeural`), `VPOS_EDGE_TTS_RATE` (`+5%`; example file uses `-5%`), `VPOS_EDGE_TTS_VOLUME` (`+0%`), `VPOS_EDGE_TTS_TIMEOUT` (`60`; example `120`) |
| `fish-audio` | `FISH_API_KEY` (required, startup fails without it), `FISH_MODEL` (`s2.1-pro-free`), `FISH_VOICE_NIGHTMARE`, `FISH_VOICE_SLAX`; the voice catalog also lists Explainer, Engaging Narrator and Alex |
| `elevenlabs` | `VPOS_ELEVENLABS_API_KEY` (required), `VPOS_ELEVENLABS_VOICE_ID` |
| `openai` | `VPOS_OPENAI_API_KEY` (required), `VPOS_OPENAI_VOICE` (`alloy`) |

## AI and visuals

| Variable | Notes |
| --- | --- |
| `VPOS_GEMINI_API_KEY` | The key the app uses everywhere (`config.gemini.apiKey`). **`.env.example` lists `GEMINI_API_KEY`, which `config` does not read**; use the `VPOS_` name. Optional in code: without it enrichment is skipped and heuristics run |
| `GEMINI_API_KEY` | fallback read only by the entity detector and the Gemini image provider |
| `GEMINI_IMAGE_API_KEY` | Gemini image provider (falls back to `GEMINI_API_KEY`) |
| `VPOS_ANTHROPIC_API_KEY` | reserved; not used by the pipeline |
| `VPOS_PEXELS_API_KEY`, `VPOS_PIXABAY_API_KEY` | stock video, then images |
| `VPOS_UNSPLASH_ACCESS_KEY` | stock photos |
| `VPOS_WIKIMEDIA_USER_AGENT` | descriptive User-Agent for Wikimedia (no key needed) |
| `CLOUDFLARE_IMAGE_URL`, `CLOUDFLARE_IMAGE_KEY` | Cloudflare Workers AI image worker (only for AI-visual jobs) |
| `ENABLE_TWO_PASS_KEYWORDS` | `true` switches to the two-pass keyword generator (default off) |

## Tools

| Variable | Default | Notes |
| --- | --- | --- |
| `VPOS_FFMPEG_PATH` | `ffmpeg` | |
| `VPOS_CHROME_PATH` | auto-detect | Chrome/Chromium for cards and source recordings |
| `VPOS_SOURCE_FPS` | `24` | frame rate of source recordings |
| `VPOS_FONT_REGULAR`, `VPOS_FONT_BOLD` | OS lookup | absolute font paths |
| `VPOS_CAPTION_FONT`, `VPOS_QUOTE_FONT` | | font family overrides |
| `VPOS_ENABLE_CAPTIONS` | on | `false` turns captions off |

## Pipeline features (`config.features`)

| Variable | Default | Effect |
| --- | --- | --- |
| `VPOS_SHOTS` | `true` | split long scenes into shots |
| `VPOS_SHOT_FADE` | `0.2` | default crossfade, seconds |
| `VPOS_IMAGE_MOTION` | `true` | eased camera motion on stills |
| `VPOS_KEEP_CLIPS` | `true` | keep per-scene clips so scene swap re-renders one scene |
| `VPOS_ADAPTIVE_PROFILE` | `true` | AI script profile adapts pacing, captions and cards |
| `VPOS_CITED_QUOTES` | `true` | quote cards for quotes with a named speaker |
| `VPOS_VISION_CHECK`, `VPOS_VISION_MAX_REPAIRS` | `true`, `8` | Gemini looks at chosen visuals and re-picks mismatches |
| `VPOS_MATCH_SCORE`, `VPOS_MATCH_MODE`, `VPOS_MATCH_MAX_REPAIRS` | `true`, `balanced`, `20` | score each shot 0-100 and re-pick weak ones (`lenient` `balanced` `strict`) |
| `VPOS_SOURCE_SHOTS`, `VPOS_WEB_SOURCES` | `true`, `true` | record the Wikipedia or web-article passage that backs a fact |
| `VPOS_SOURCE_SHOT_SHARE`, `VPOS_SOURCE_SHOT_MAX` | `0.12`, `8` | max share of scenes, max per video |
| `VPOS_MOTION_3D`, `VPOS_MOTION_MAX` | `true`, `10` | Chrome-rendered cards and an upper bound per video |
| `VPOS_AI_CARDS` | `true` | AI-chosen data cards |
| `VPOS_CAM_MOVES` | `true` | camera moves on stock video |
| `VPOS_LOOK` | `auto` | `none` or `teal_orange warm cool faded_film bleach mono_tint vhs glow grain vignette` |
| `VPOS_SFX`, `VPOS_SFX_VOLUME` | `true`, `0.55` | synthesized sound design |
| `VPOS_GRADE` | `true` | brightness matching between stock clips (max ±0.07) |
| `VPOS_END_HOLD` | `0.6` | seconds the last picture is held |

## Batch queue

`VPOS_BATCH_CONCURRENCY` (default `1`), `VPOS_BATCH_MAX_ATTEMPTS` (default `2`).

## Not in the code

A local `.env` may still carry `ENABLE_ARTICLE_SCREENSHOTS` or `sport_monks_api_key`. No application code reads them
(only two tests mention them); they can be deleted.
