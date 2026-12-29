# Deployment

Suggested server (not enforced by the code): 4 vCPU, 8 GB RAM, 40 GB SSD, Ubuntu 22.04 or 24.04. Rendering and Chrome
card recording are CPU- and memory-heavy.

## Install

- Node 20+, MySQL 8, FFmpeg 6+ with `libx264` and `libvpx-vp9`, Google Chrome or Chromium
- Python 3 and `pip install edge-tts` if you use Edge TTS (set `VPOS_EDGE_TTS_PYTHON=python3`)
- A TrueType sans-serif font (DejaVu Sans, Liberation Sans or FreeSans are looked up automatically on Linux)
- `cd server && npm install && npm run db:setup` (applies `server/src/db/migrations/*.sql` once each)
- `cd client && npm install && npm run build`, then serve `client/dist` and proxy `/api` to the server port

## Settings that matter for a real deployment

- `JWT_SECRET`: a long random value (the default is public)
- `VPOS_TTS_PROVIDER`: `edge-tts` or `fish-audio` (the default `mock` is silent), plus `FISH_API_KEY` for Fish
- `VPOS_GEMINI_API_KEY` and `VPOS_PEXELS_API_KEY` for good visuals; see [CONFIGURATION](CONFIGURATION.md)
- `VPOS_BATCH_CONCURRENCY=1` unless the machine is large
- Upload some music in Settings → Music Library, or videos render without any

## Before exposing it

`/api/storage` serves generated files with no authentication. Put the server behind a reverse proxy and restrict that
path, or fix it in code. Read [DEPLOYMENT_AUDIT.md](DEPLOYMENT_AUDIT.md) (2026-09-28) for the older findings and
re-check each one.
