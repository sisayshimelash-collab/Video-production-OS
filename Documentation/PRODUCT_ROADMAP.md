# Visay – Live Product Roadmap

## Product vision (authoritative)
ZERO-CONFIG: the user pastes a script and downloads the finished video.
No niches, no prompts, no keyword review. The system:
1. Understands the script (auto "creative brief": genre, tone, audience, pace,
   visual style, voice, music mood, aspect ratio) – replaces niches/custom prompts.
2. Directs every scene automatically with a fallback chain
   (article screenshot / real-entity image / stock / generated image / animated
   graphic) – the last step is always a generated motion-graphic card, so a scene
   is never blank.
3. Self-checks quality (visual-to-text relevance score, de-duplication, auto re-pick).
4. Shows progress only, then preview + download. Editor UI is OPTIONAL/advanced.

Legal/cost guardrails: default to licensed or safe sources (Wikimedia, stock,
generated, own graphics); article screenshots only where fair use is clear or off;
per-user quotas because each video makes many AI calls.

Phase order below is superseded where it conflicts: Phase 3 (auto brief + auto
director + removal of KEYWORD_REVIEW pause) is now the priority after Phase 1;
Phase 4 (editor) is demoted to optional.

(Original wording follows.)
Goal: a user enters a script, AI directs the video (motion graphics, captions,
idea animations), the user tweaks it in a live editor, and renders on demand.

## Zero-config pipeline (done, v1)
- [x] Creative brief (AI + offline heuristic fallback) – `services/brief/`
- [x] 7 built-in style presets replace niches – `services/brief/style-presets.js`
- [x] `POST /api/jobs {script}` (or `auto:true`) -> no niche/prompt/voice/mode needed,
      KEYWORD_REVIEW skipped (`reviewKeywords:true` opts back in)
- [x] UI: "Auto" checkbox (default on) sends script only
- [x] Auto scene director v1 – `services/director/`: offline relevance ranking of every candidate,
      widening to fallback keywords when results look weak, scene-aware generic fallbacks,
      GUARANTEED animated title card (FFmpeg-only) instead of black screen, final self-check
      (files exist / weak / duplicates / repair) saved as `job.directorReport`
- [x] Director v2 – `director/vision-check.js`: Gemini looks at one frame per scene (6 per call), scores 0-10
      vs the narration; scores <6 are re-picked with the model's suggested query (verified, must beat the
      original by 2), clearly wrong (<=2) with no better option -> title card. Off without a key or with
      `VPOS_VISION_CHECK=false`; repairs capped by `VPOS_VISION_MAX_REPAIRS` (default 8). Never fails a job.
- [x] Script profile: AI reads the script's form (story/list/how-to/news/explainer/opinion/motivational) + each scene's visual intent; adapts guidance, captions, pace; stat + concept cards (`VPOS_ADAPTIVE_PROFILE`)
- [x] "Swap this visual": scene grid after render, search/alternatives, title-card option, re-renders only that scene (clips are kept; `VPOS_KEEP_CLIPS`)
- [x] Premium dark UI (aurora backdrop, icon tabs with sliding indicator, animated panels) and eased Ken Burns motion on still images (`VPOS_IMAGE_MOTION`)
- [ ] Scene-to-scene crossfade transitions (clips are currently concat-copied, so cuts are hard)
- [ ] Director v3: show `visualQA` / `directorReport` in the UI, vision check for video clips (multiple frames)
- [x] Cited-quote animation (named attribution only, <=25% of scenes, credits ledger)
- [x] Topic->script (POST /api/scripts/generate + "Write one from a topic" panel; needs Gemini key)
- [x] Metadata + thumbnail (titles, description w/ chapters + credits, tags, 1280x720 thumbnail; "Ready to publish" panel)
- [x] Batch queue (topics or scripts, persisted in storage/batches, retries, resume after restart, Batch tab)
- [ ] YouTube upload/scheduling (needs a Google OAuth app)

## Phase 1 – Foundation (in progress)
- [x] Cross-platform fonts (no hardcoded `C:/Windows/Fonts`) – `video/font.helper.js`
- [x] Word-timed captions burned in via ASS – `captions/caption.service.js`
      styles: `classic`, `karaoke` (word highlight), `pop`
- [x] Scene Timeline JSON (schema + builder + validator) – `timeline/timeline.service.js`
      The single document the AI planner, editor UI and renderer will share.
- [ ] Real word timings from TTS / Whisper (currently estimated from text length)
- [ ] Job queue (BullMQ + Redis) and DB-backed job state (needs MySQL running)

## Phase 2 – Composition renderer
- Remotion (or Puppeteer frame capture) renders the Timeline JSON.
- Port stat card / chart / timeline / quote primitives to animated components.
- Transitions, lower thirds, kinetic text, "idea" animation templates.
- FFmpeg stays for final encode + music mix.

## Phase 3 – AI Director
- Gemini emits a validated per-scene plan:
  `visual.type`, `motion`, `caption.style`, `emphasis` words, `transition`.
- Style packs per niche; "make it punchier / more cinematic" rewrite actions.
- Fallback to current keyword logic if the plan is invalid.

## Phase 4 – Editor UI
- Script | scene timeline | live preview (same React components as renderer).
- Per-scene: swap asset, edit caption, change animation, regenerate with AI note.
- Re-render only changed scenes.

## Phase 5 – Launch
- Object storage (S3/R2), signed URLs, quotas + credits, Stripe.
- Rate limiting, secrets hardening (JWT secret / DB defaults), monitoring.
- Licensing review (Wikimedia, stock, article screenshots).
