# Visay --- Product & Engineering Roadmap

**Document purpose:** One execution plan for Visay, covering the
existing Idea-to-Video engine, production readiness, SaaS launch, and
the planned Intelligent Video Editor.

**Product direction:** Visay is an AI video production studio for
YouTube creators, especially educational, documentary, and
faceless-video creators.

> **Product promise:** From an idea to a finished story. From raw
> footage to a polished video.

This roadmap separates what exists today from what is planned. Do not
market a planned capability as available until it has been implemented,
tested, and released.

------------------------------------------------------------------------

## 1. Product scope and principles

### 1.1 Product engines

Visay will contain two main production workflows:

1.  **Idea-to-Video** --- turn a topic or script into a complete video
    with narration, visuals, graphics, captions, sound design, and
    publishing metadata.
2.  **Intelligent Video Editor** --- turn uploaded raw footage,
    initially talking-head footage, into a polished edit by
    understanding the speech and visual content, then applying cuts,
    captions, contextual visuals, motion graphics, and sound design.

Both workflows should share reusable capabilities where appropriate:
project management, media storage, transcription and timing, visual
search, graphics/cards, rendering, export, user accounts, usage
tracking, and job status.

### 1.2 Product principles

-   Make the finished video materially better, not merely more
    automated.
-   Prioritize reliability and output quality over adding more settings.
-   Keep generation understandable: show progress, errors, and what the
    system is doing.
-   Use sensible defaults; expose advanced controls progressively.
-   Never charge users for a failed job caused by Visay.
-   Keep user projects and media isolated between accounts.
-   Make every long-running job resumable or safely retryable where
    practical.
-   Measure actual cost and render time before finalizing credit limits.
-   Preserve the existing FreshMinds and other projects; Visay work
    stays in its own repository and environment.

------------------------------------------------------------------------

## 2. Current baseline --- 29 December 2026

### 2.1 Existing Idea-to-Video capabilities

The current local application accepts a script or topic and can generate
a video plus title, description, tags, and thumbnail.

Implemented capabilities reported as working:

-   Multi-user authentication with JWT access and refresh tokens.
-   Per-user data isolation in application data.
-   Batch job queue and project/library view.
-   Scene replacement and re-rendering of an individual scene.
-   Audio-first rendering and multi-shot scenes.
-   Five visual styles: Punchy/Documentary, Kinetic, Cinematic,
    Explainer, and Calm.
-   Automatic style selection, although the Cinematic selection
    condition is currently unreachable with the available preset names.
-   3D photo, statistic, title, explainer, closing, and eight AI
    data-card types.
-   Camera moves, visual looks, transitions, and effects.
-   Sound design, caption chunking, brightness matching, adaptive
    dimming, and end hold.
-   Edge TTS and Fish Audio exposed in the UI. ElevenLabs and OpenAI
    providers exist in code but are not currently exposed in the UI.
-   Landscape 1920×1080 and portrait 1080×1920 output at 30 fps.

The application is currently running locally, not deployed to the VPS.

### 2.2 Test baseline

Latest reported full test run:

-   67 suites
-   761 tests
-   732 passed
-   29 failed across 8 suites
-   Approximate pass rate: 96.2%

Failing suites:

-   `parser/gemini`
-   `entity-detector.service`
-   `entity-detector`
-   `resource-caching`
-   `resource.service`
-   `pipeline-error-handling`
-   `wikimedia.provider`
-   `wikimedia`

The six Gemini parser failures were already present at a previous
commit. Do not assume all other failures were introduced by the latest
changes. Investigate the actual root causes before modifying tests or
implementation.

### 2.3 Known issues and risks

**Critical security and operations** - `/api/storage` is served without
authentication and per-user authorization. - `JWT_SECRET` has a public
fallback value. - Refresh tokens are stored in plaintext. - The database
session expiry is hard-coded to seven days while the configuration says
30 days. - Chrome is not validated at startup, although card/source
recording depends on it. - There is no Dockerfile or Compose
configuration.

**Generation and output quality** - Edge TTS produces word timings, but
those timings are not passed into `scene.words`; captions and shot
planning therefore use estimated timings. - Fish Audio does not
currently provide word timings through the existing flow. - Abstract
script lines can receive weak stock visuals. - Similar or repeated
footage can appear across scenes. - Automatic style selection cannot
currently choose Cinematic because the selector checks for preset names
that are not in the available preset list. - Some captions still produce
forced one-word chunks. - Camera moves skip single-shot scenes. - No
bundled background music is provided; a fresh library may be empty. -
The current default TTS provider is `mock`, which can produce silent
narration unless configured or overridden.

**Developer experience and repository housekeeping** - One-off scripts
are scattered in `server/`. - Older migration scripts coexist with the
current migration directory. - Generated MP4 files are present in the
repository root but ignored by Git. - `.env.example` was out of sync
with code; corrections are currently uncommitted. - There are
uncommitted changes for camera moves, looks, and documentation.

------------------------------------------------------------------------

## 3. Delivery strategy

Build and release in this order:

1.  Secure and stabilize the existing Idea-to-Video engine.
2.  Improve output quality and verify real end-to-end generation.
3.  Run a controlled private beta for Idea-to-Video.
4.  Add SaaS billing, usage limits, and production operations around a
    proven workflow.
5.  Build the Intelligent Video Editor as the second engine.
6.  Release the editor first as a controlled beta with Auto Mode.
7.  Add Review Mode and advanced editing controls after Auto Mode
    produces consistently good results.
8.  Scale only after cost, quality, and reliability are measured.

**Important:** Do not pause the first engine indefinitely to build the
second. Idea-to-Video is the first product to monetize. The video editor
is a planned second engine and should reuse stable infrastructure rather
than destabilize the first.

------------------------------------------------------------------------

# Phase 0 --- Repository checkpoint and engineering hygiene

**Goal:** Establish a safe, reproducible baseline before changing core
behavior.

### Tasks

-   [ ] Review every uncommitted change.
-   [ ] Confirm `.env` and secrets are not tracked by Git.
-   [ ] Confirm generated videos, temporary renders, and user media are
    outside tracked source files.
-   [ ] Review `.gitignore` for environment files, media, logs, cache,
    and temporary output.
-   [ ] Move useful one-off scripts into `server/scripts/`; delete
    obsolete scripts only after confirming they are no longer needed.
-   [ ] Confirm the active migration path is `server/src/db/migrations/`
    and document the supported setup command.
-   [ ] Remove or document empty/obsolete directories such as
    `server/src/services/semantic/`.
-   [ ] Update the README and `.env.example` to match actual code and
    supported providers.
-   [ ] Add a clear local setup and troubleshooting section.
-   [ ] Commit the reviewed changes with a meaningful commit message.
-   [ ] Push the checkpoint to the remote repository.
-   [ ] Tag the checkpoint if it is a known-good baseline.

### Acceptance criteria

-   A clean clone can be configured using documented steps.
-   No secrets or generated user media are committed.
-   The active migration path and environment variables are unambiguous.
-   Git status is clean after the checkpoint is pushed.

------------------------------------------------------------------------

# Phase 1 --- Security and production foundations

**Goal:** Remove critical risks before exposing the application to
external users.

### 1.1 Storage authorization

-   [ ] Require authentication for `/api/storage`.
-   [ ] Verify that the requested storage object belongs to the
    authenticated user.
-   [ ] Prevent path traversal and arbitrary file access.
-   [ ] Apply the same ownership checks to thumbnails, generated videos,
    source media, and other private assets.
-   [ ] Confirm unauthorized and cross-user requests return safe errors.
-   [ ] Add tests for unauthenticated access, cross-user access, invalid
    paths, and valid owner access.

**Acceptance criteria:** A user cannot read another user's files by
guessing or changing a job ID or storage path.

### 1.2 Authentication and session security

-   [ ] Remove the public fallback for `JWT_SECRET`.
-   [ ] Fail production startup when required secrets are missing or
    weak.
-   [ ] Hash refresh tokens before storing them.
-   [ ] Reconcile database session expiry with `JWT_REFRESH_EXPIRES_IN`.
-   [ ] Ensure refresh, logout, rotation, and revocation behavior is
    consistent.
-   [ ] Add tests for expired, revoked, rotated, malformed, and
    cross-user tokens.
-   [ ] Review access-token lifetime and refresh-token lifecycle.

**Acceptance criteria:** Production cannot start with a known default
secret; raw refresh tokens are not stored; configured and database
expiry behavior agree.

### 1.3 Runtime validation and deployment readiness

-   [ ] Validate FFmpeg and Chrome availability at startup.
-   [ ] Report the exact missing dependency and
    installation/configuration guidance.
-   [ ] Verify required directories and permissions.
-   [ ] Add health checks for application and database connectivity.
-   [ ] Define safe job cleanup and temporary-file cleanup behavior.
-   [ ] Document required CPU, RAM, disk, and runtime dependencies.
-   [ ] Prepare Docker/Compose only if it makes deployment more
    reproducible; do not introduce containers merely for appearance.

**Acceptance criteria:** Missing render dependencies are detected before
a user submits a job, and deployment requirements are documented.

------------------------------------------------------------------------

# Phase 2 --- Idea-to-Video reliability and test recovery

**Goal:** Make the current engine dependable before feature expansion.

### 2.1 Triage all failing tests

Investigate the eight failing suites individually. For each failure:

1.  Reproduce it from a clean test run.
2.  Identify whether the cause is implementation, fixture, mock,
    environment, or an outdated expectation.
3.  Record the root cause.
4.  Fix the underlying issue.
5.  Add or update a regression test.
6.  Re-run the affected suite and the full suite.

Priority order:

-   [ ] `pipeline-error-handling` --- ensure failed jobs are handled
    safely and users receive meaningful errors.
-   [ ] `resource.service` and `resource-caching` --- investigate shared
    resource lifecycle and caching behavior.
-   [ ] `entity-detector.service` and `entity-detector` --- investigate
    entity detection and matching behavior.
-   [ ] `wikimedia.provider` and `wikimedia` --- investigate provider
    behavior, parsing, and test assumptions.
-   [ ] `parser/gemini` --- investigate the six known failures without
    assuming they are new.

Do not make tests pass by weakening assertions or skipping meaningful
coverage.

### 2.2 End-to-end job verification

-   [ ] Run complete jobs with network access enabled.
-   [ ] Test a short script, a 5-minute target, a 10-minute target, and
    a 20-minute target.
-   [ ] Test landscape and portrait.
-   [ ] Test every supported TTS provider exposed in the UI.
-   [ ] Test each visual style and the automatic style selector.
-   [ ] Test normal completion, provider failure, timeout, retry,
    cancellation, and partial failure.
-   [ ] Inspect final video and intermediate scene renders.
-   [ ] Verify title, description, tags, and thumbnail generation.
-   [ ] Record generation duration, retries, CPU/RAM peak, and provider
    usage.

### Acceptance criteria

-   Every known test failure is either fixed or documented with a
    verified external/environmental reason and a tracked follow-up.
-   Full end-to-end generation works in a network-enabled environment.
-   Failed jobs do not leave the project in a misleading completed
    state.
-   A user can understand what failed and whether retrying is safe.

------------------------------------------------------------------------

# Phase 3 --- Idea-to-Video output quality

**Goal:** Improve the perceived quality of generated videos, not just
successful rendering.

### 3.1 Accurate narration and caption timing

-   [ ] Trace Edge TTS `audioTimings` through the pipeline.
-   [ ] Map returned word timings into the `scene.words` structure used
    by captions and shot planning.
-   [ ] Preserve timing through scene splitting and multi-shot planning.
-   [ ] Define a reliable fallback for providers without word-level
    timing.
-   [ ] Avoid claiming precise word synchronization when timings are
    estimated.
-   [ ] Test long sentences, punctuation, pauses, numbers, and unusual
    names.
-   [ ] Improve caption chunking to avoid unnecessary one-word phrases.

**Acceptance criteria:** Edge TTS captions use actual timing data where
available; providers without timing use a documented fallback; captions
remain readable and synchronized.

### 3.2 Visual relevance and variety

-   [ ] Improve search queries for abstract concepts.
-   [ ] Use the script context and scene intent when selecting visuals.
-   [ ] Add cross-scene similarity checks to reduce repeated or
    look-alike footage.
-   [ ] Penalize reuse of the same source or visually similar clips
    where alternatives exist.
-   [ ] Preserve a deliberate reuse when it supports continuity.
-   [ ] Make weak matches visible in the scene review workflow.
-   [ ] Test with educational, documentary, historical, science,
    technology, and abstract scripts.

**Acceptance criteria:** A representative test set has fewer visibly
irrelevant or repeated shots, without reducing visual availability to
the point that scenes become empty.

### 3.3 Style and camera behavior

-   [ ] Fix the Cinematic auto-selection mismatch using the actual
    available preset names.
-   [ ] Add tests proving each style can be selected by Auto Mode when
    its conditions apply.
-   [ ] Review camera-move behavior for single-shot scenes.
-   [ ] Confirm every camera move has a safe fallback for unsupported
    media.
-   [ ] Expose looks and camera moves in the UI only after their
    behavior and defaults are stable.
-   [ ] Keep automatic defaults strong so users do not need to tune
    every scene.

### 3.4 Music and sound

-   [ ] Define a small, licensed or otherwise commercially cleared
    default music library.
-   [ ] Add a default soundtrack experience so fresh installations do
    not produce silent-background videos.
-   [ ] Provide sensible volume ducking under narration.
-   [ ] Check sound-effect levels and avoid distracting repetition.
-   [ ] Document asset source and license/usage restrictions.
-   [ ] Allow users to disable music or replace it.

### 3.5 Quality assurance library

Create a repeatable sample set with at least:

-   [ ] Educational explainer.
-   [ ] Historical documentary.
-   [ ] Science/technology topic.
-   [ ] Abstract or motivational topic.
-   [ ] Finance topic.
-   [ ] Short vertical video.
-   [ ] Long-form 10--20 minute video.

For every sample, inspect:

-   Narration quality and pronunciation.
-   Caption synchronization and readability.
-   Visual relevance and repetition.
-   Scene pacing and transitions.
-   Graphics and card layout.
-   Audio balance.
-   Final frame and ending.
-   Metadata and thumbnail quality.

### Acceptance criteria

A small, repeatable benchmark set demonstrates improvements. Do not rely
only on a successful FFmpeg exit code.

------------------------------------------------------------------------

# Phase 4 --- Private beta for Idea-to-Video

**Goal:** Validate the product with a small number of real creators
before a public launch.

### 4.1 Beta scope

-   [ ] Invite a small group of educational, documentary, and faceless
    YouTube creators.
-   [ ] Keep the beta controlled while monitoring cost and quality.
-   [ ] Provide a clear supported input format and expected output.
-   [ ] Provide a way to report bad visuals, captions, narration, and
    failed jobs.
-   [ ] Collect permission before using customer outputs as public
    examples.
-   [ ] Establish a support and incident-response process.

### 4.2 User experience

-   [ ] Make the first project flow understandable without a tutorial.
-   [ ] Show job stages and progress.
-   [ ] Display meaningful errors and safe retry actions.
-   [ ] Explain output resolution, aspect ratio, and expected generation
    time.
-   [ ] Make download/export straightforward.
-   [ ] Clearly distinguish completed, failed, cancelled, and processing
    jobs.

### 4.3 Beta metrics

Track:

-   Project creation to successful completion rate.
-   Job failure rate and most common failure reasons.
-   Average and p95 generation time by video length.
-   Cost per successful video.
-   Number of retries per video.
-   Percentage of generated scenes manually replaced.
-   User satisfaction with narration, visuals, captions, and overall
    output.
-   Repeat usage and weekly active creators.

### Exit criteria

-   Users can complete the core workflow without founder intervention
    for ordinary cases.
-   The most common failure modes are understood and manageable.
-   Cost per successful output is measured.
-   Users demonstrate repeat usage or give clear evidence of willingness
    to pay.

------------------------------------------------------------------------

# Phase 5 --- SaaS monetization and production operations

**Goal:** Turn the validated Idea-to-Video workflow into a sustainable
paid service.

### 5.1 Usage and credit system

Use monthly credits rather than unlimited generation.

Initial planning assumption, subject to measured costs:

-   One credit represents up to 10 minutes of standard output.
-   Idea-to-Video: 10 minutes = 1 credit; 20 minutes = 2 credits.
-   Re-render after a user-requested change may consume a small partial
    credit.
-   A generation failure caused by Visay should not consume customer
    credits.

Before setting final limits, measure at least ten videos across
supported lengths and providers.

Record:

-   Gemini/API usage.
-   Fish Audio usage where applicable.
-   Visual search and image-generation usage.
-   Storage and transfer.
-   Render time and compute resources.
-   Retry and failure rates.
-   Total cost per successful video.

### 5.2 Subscription plans --- draft only

International planning draft:

  Plan        Monthly price   Included credits
  --------- --------------- ------------------
  Starter              \$19                  8
  Creator              \$39                 20
  Pro                  \$79                 45

These are hypotheses, not final prices. Validate them against measured
cost, creator willingness to pay, payment fees, and support costs.

Ethiopian test-price hypotheses:

  Plan        Monthly price   Included credits
  --------- --------------- ------------------
  Basic             990 ETB                  2
  Creator         1,990 ETB                  5
  Pro             3,990 ETB                 12

Confirm payment provider capabilities, recurring billing support,
settlement, fees, and refund handling before implementing subscription
automation.

### 5.3 Billing and entitlement controls

-   [ ] Implement server-side credit accounting.
-   [ ] Make credit deductions idempotent.
-   [ ] Reserve credits when a job starts and settle them according to
    successful usage.
-   [ ] Refund credits for qualifying Visay-caused failures.
-   [ ] Prevent concurrent jobs from overspending the same balance.
-   [ ] Keep a ledger of grants, reservations, deductions, refunds, and
    adjustments.
-   [ ] Add plan limits and clear upgrade prompts.
-   [ ] Add admin tools for support adjustments with audit logs.

### 5.4 Production operations

-   [ ] Deploy to a controlled production environment.
-   [ ] Configure secrets securely.
-   [ ] Set up backups and restore tests.
-   [ ] Add logs, error monitoring, queue monitoring, and alerts.
-   [ ] Set concurrency limits based on measured CPU/RAM.
-   [ ] Define storage retention and deletion policy.
-   [ ] Monitor per-user usage and abuse.
-   [ ] Establish incident response and rollback procedures.
-   [ ] Test payment webhooks and duplicate event handling.

### Exit criteria

-   Paid usage is metered correctly.
-   Customers are not charged for qualifying platform failures.
-   Operational costs and gross margin are visible.
-   Support can diagnose failed jobs without manually inspecting the
    user's machine.

------------------------------------------------------------------------

# Phase 6 --- Intelligent Video Editor: product definition and foundation

**Goal:** Build the second engine for creators who already have raw
footage and want Visay to edit it.

This is a new product workflow, not an already completed feature. Start
with talking-head footage and expand only after the core editing quality
is proven.

### 6.1 Target workflow

User uploads raw footage. Visay analyzes the audio and video,
understands what is being said and shown, creates an edit plan, then
renders a polished video.

Initial input: - One talking-head video, with optional additional
video/audio assets. - Common video formats supported by the chosen
media-processing stack. - Optional target platform, aspect ratio, style,
and desired duration.

Initial output: - Edited video. - Contextual captions. - Removal or
reduction of dead air and obvious mistakes. - Appropriate cuts and
reframing. - Relevant stock footage or supporting visuals where
useful. - Motion graphics and emphasis text. - Balanced audio and
background music. - Export in selected aspect ratio.

### 6.2 Modes

**Auto Mode --- build first** - Visay makes the editing decisions. - The
user selects a target style and output format, then reviews the
result. - Keep controls minimal and defaults reliable.

**Review Mode --- build after Auto Mode** - Visay proposes an edit
plan. - User can inspect and adjust cuts, captions, supporting visuals,
text, and selected effects. - User can approve and render the final
result. - Changes should re-render only affected sections where
feasible.

### 6.3 Shared infrastructure

Reuse stable existing capabilities where practical:

-   User accounts and project ownership.
-   Storage and media library.
-   Job queue and progress tracking.
-   FFmpeg rendering infrastructure.
-   Visual search and stock providers.
-   Graphics/cards and motion templates.
-   Caption renderer.
-   Audio mixing and sound design.
-   Export and download handling.
-   Credit ledger and usage analytics.

Do not force the existing scene model onto raw-footage editing if it
does not fit. Introduce only the minimum editor-specific data model
needed to represent source media, transcript segments, edit decisions,
timeline segments, and rendered outputs.

------------------------------------------------------------------------

# Phase 7 --- Intelligent Video Editor: analysis pipeline

**Goal:** Convert raw footage into structured information that can
support good editing decisions.

### 7.1 Ingest and media inspection

-   [ ] Upload raw footage with file-size and format validation.
-   [ ] Store source media under the authenticated user's ownership.
-   [ ] Extract duration, resolution, frame rate, audio streams, and
    metadata.
-   [ ] Generate proxy media or low-resolution analysis copies where
    useful.
-   [ ] Extract audio for speech analysis.
-   [ ] Generate thumbnails and scene/shot samples.
-   [ ] Handle upload interruption and safe retry.
-   [ ] Preserve the original media unchanged.

### 7.2 Speech and transcript understanding

-   [ ] Transcribe speech with timestamps.
-   [ ] Identify sentence and phrase boundaries.
-   [ ] Detect long pauses and likely dead air.
-   [ ] Identify repeated phrases and obvious verbal mistakes.
-   [ ] Detect emphasis, questions, key claims, and important
    statements.
-   [ ] Identify topic changes and content sections.
-   [ ] Preserve transcript confidence and uncertainty.
-   [ ] Allow the user to correct transcript text before final rendering
    in Review Mode.

Do not automatically remove a pause or phrase solely because it is long.
Context matters; a pause may be intentional.

### 7.3 Visual understanding

-   [ ] Detect shot boundaries and major visual changes.
-   [ ] Sample frames for analysis.
-   [ ] Identify whether the speaker is visible and where they are
    positioned.
-   [ ] Detect major framing changes and potentially unusable footage.
-   [ ] Identify visual moments that correspond to spoken content.
-   [ ] Detect sections where a crop or reframe would cut off the
    speaker.
-   [ ] Keep analysis results linked to source timestamps.

### 7.4 Edit-decision generation

Build a structured edit plan containing:

-   Source in/out timestamps.
-   Keep, remove, or shorten decisions.
-   Reason for each suggested cut.
-   Caption text and timing.
-   Emphasis words or phrases.
-   Reframe/crop decisions.
-   Supporting visual suggestions.
-   Motion graphic or title suggestions.
-   Music and sound-effect cues.
-   Transition decisions.
-   Confidence or review flags for uncertain decisions.

### Acceptance criteria

For a set of representative talking-head videos, Visay can produce a
timestamped transcript and a reviewable edit plan. The plan must map
back to the original media accurately.

------------------------------------------------------------------------

# Phase 8 --- Intelligent Video Editor: Auto Mode MVP

**Goal:** Deliver an end-to-end automatic editor that creates a
noticeably better video from raw talking-head footage.

### 8.1 First MVP scope

-   [ ] Upload one raw talking-head video.
-   [ ] Analyze audio and video.
-   [ ] Generate a transcript with timestamps.
-   [ ] Remove clearly unnecessary dead air, subject to conservative
    thresholds.
-   [ ] Remove confidently detected repeated takes or obvious mistakes
    only when safe.
-   [ ] Keep the speaker's meaning and sentence context intact.
-   [ ] Apply jump cuts or smooth cuts.
-   [ ] Add synchronized captions.
-   [ ] Emphasize important phrases with animated text.
-   [ ] Reframe for landscape or portrait output.
-   [ ] Add relevant supporting visuals for selected sections.
-   [ ] Add simple motion graphics where they improve understanding.
-   [ ] Mix narration, music, and sound effects.
-   [ ] Render and export the final video.

### 8.2 Editing styles

Start with a small number of styles that are meaningfully different:

-   **Clean:** restrained captions, clean cuts, minimal effects.
-   **Dynamic:** stronger pacing, animated emphasis, more frequent
    visual changes.
-   **Documentary:** contextual supporting visuals, measured pacing,
    structured titles.
-   **Educational:** clear topic labels, definitions, diagrams/cards,
    and readable captions.

Avoid adding many styles before these produce consistent results.

### 8.3 Safety and quality constraints

-   Never change the speaker's meaning through cuts.
-   Avoid cuts that make speech sound unnatural.
-   Do not add unrelated stock footage just to fill a visual gap.
-   Do not cover the speaker's face with captions or graphics.
-   Avoid excessive zooms, transitions, and sound effects.
-   Preserve the original source file.
-   Flag low-confidence edits for review rather than making aggressive
    changes.
-   Make it possible to compare source and final output.

### Acceptance criteria

-   A creator can upload a talking-head recording and receive a complete
    edited video without manually editing the timeline.
-   Speech remains coherent and captions are synchronized.
-   The output is visually consistent and suitable for creator review.
-   The system exposes uncertain or potentially destructive decisions
    rather than silently making them.

------------------------------------------------------------------------

# Phase 9 --- Intelligent Video Editor: Review Mode and editing controls

**Goal:** Give creators control without requiring a professional editing
workflow.

### 9.1 Review experience

-   [ ] Show the source video and generated result.
-   [ ] Show a transcript aligned to timestamps.
-   [ ] Show proposed cuts and removed sections.
-   [ ] Allow restoring a removed section.
-   [ ] Allow marking a section for removal.
-   [ ] Allow editing transcript/caption text.
-   [ ] Allow changing caption style and position.
-   [ ] Allow replacing or removing supporting visuals.
-   [ ] Allow editing titles, emphasis text, and graphics.
-   [ ] Allow changing music and volume.
-   [ ] Allow changing output aspect ratio.
-   [ ] Allow previewing a section before full render.

### 9.2 Efficient re-rendering

-   [ ] Track which timeline sections are affected by each edit.
-   [ ] Re-render only affected sections when technically safe.
-   [ ] Reuse unchanged media and render artifacts.
-   [ ] Keep render state consistent after edits.
-   [ ] Prevent stale previews from being mistaken for the latest
    version.

### Acceptance criteria

A creator can correct Visay's editing decisions without restarting the
entire project or losing previous work.

------------------------------------------------------------------------

# Phase 10 --- Editor quality, performance, and beta

**Goal:** Validate that the editor saves creators meaningful time and
produces outputs they are willing to publish.

### 10.1 Benchmark set

Test different real-world source recordings:

-   [ ] Clean studio talking-head footage.
-   [ ] Webcam or low-light footage.
-   [ ] Recording with long pauses.
-   [ ] Recording with verbal mistakes and repeated takes.
-   [ ] Recording with background noise.
-   [ ] Recording with multiple topic sections.
-   [ ] Vertical source footage.
-   [ ] Landscape source footage.
-   [ ] Different speech speeds and accents.

### 10.2 Quality measurements

Track:

-   Transcript word error and timestamp alignment.
-   False cuts that remove meaningful speech.
-   Missed dead-air sections.
-   Caption synchronization.
-   Face and subject framing.
-   Supporting visual relevance.
-   Render time per minute of source footage.
-   Peak CPU/RAM and temporary storage use.
-   Cost per finished minute.
-   Percentage of edit decisions users change.
-   User-reported time saved.
-   Percentage of outputs users consider publishable.

### 10.3 Beta process

-   [ ] Invite a small group of creators who regularly record
    talking-head videos.
-   [ ] Start with Auto Mode.
-   [ ] Collect source footage only with clear user permission and a
    documented retention policy.
-   [ ] Ask users to rate the output and identify edits they changed.
-   [ ] Fix the most common quality failures before broadening access.
-   [ ] Introduce Review Mode when the underlying edit plan is stable.

### Exit criteria

-   Users save meaningful editing time.
-   The editor preserves speech meaning and avoids destructive cuts.
-   The cost per finished minute is measured.
-   Auto Mode is reliable enough for controlled paid access.

------------------------------------------------------------------------

# Phase 11 --- Unified Visay platform and scaling

**Goal:** Make both engines feel like one coherent product.

### 11.1 Unified project experience

-   [ ] One account and project library.
-   [ ] Clear project type: Idea-to-Video or Intelligent Editor.
-   [ ] Shared media and asset library with strict ownership.
-   [ ] Shared export and download experience.
-   [ ] Shared usage and credit history.
-   [ ] Shared job status and notifications.
-   [ ] Consistent error handling and support tools.

### 11.2 Platform scaling

-   [ ] Measure real concurrency and queue behavior.
-   [ ] Separate CPU-heavy rendering capacity from web/API capacity when
    justified by load.
-   [ ] Add worker health checks and safe job recovery.
-   [ ] Add storage lifecycle and cleanup policies.
-   [ ] Add rate limits and abuse prevention.
-   [ ] Add observability for provider latency, failures, and cost.
-   [ ] Test backup restoration and deployment rollback.
-   [ ] Review security as new media and editing endpoints are added.

### 11.3 Future possibilities --- not launch commitments

Only consider these after the two core engines are stable:

-   Multiple-camera editing.
-   Multi-speaker and podcast editing.
-   Automatic short-form clips from long videos.
-   Subtitle translation and dubbing.
-   Team collaboration and approval workflows.
-   Brand kits and reusable creator templates.
-   Direct publishing integrations.
-   More advanced timeline editing.
-   Additional languages and localized creator workflows.

------------------------------------------------------------------------

## 4. Cross-phase priorities

  -----------------------------------------------------------------------
  Priority                Work                    Reason
  ----------------------- ----------------------- -----------------------
  P0                      Secure storage and      Protect user media and
                          authentication          accounts

  P0                      Remove insecure JWT     Production security
                          defaults and hash       
                          refresh tokens          

  P0                      Fix voice default and   Prevent silent output
                          provider configuration  

  P0                      Triage test failures    Reliability
                          and verify end-to-end   
                          jobs                    

  P1                      Real caption timing     Core output quality

  P1                      Visual relevance and    Core output quality
                          duplicate reduction     

  P1                      Fix automatic style     Correct product
                          selection               behavior

  P1                      Default licensed music  Complete output
                          experience              

  P1                      Private Idea-to-Video   Validate demand
                          beta                    

  P2                      Billing, credits, and   Monetization
                          production operations   

  P2                      Editor ingest,          Second engine
                          transcript, and         foundation
                          edit-plan pipeline      

  P2                      Editor Auto Mode        Second engine MVP

  P3                      Editor Review Mode      Creator control

  P3                      Unified platform and    Long-term product
                          scaling                 maturity
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 5. Suggested execution schedule

The schedule is a planning sequence, not a promise of completion. Adjust
based on university workload, available development time, test results,
and actual render performance.

  -----------------------------------------------------------------------
  Window                  Main focus              Deliverable
  ----------------------- ----------------------- -----------------------
  Week 1                  Repository checkpoint,  Secure baseline
                          security,               
                          authentication, storage 
                          access                  

  Week 2                  Test triage, runtime    Reliable Idea-to-Video
                          validation, real        pipeline
                          end-to-end tests        

  Week 3                  Caption timing, visual  Quality-improved
                          matching, style fixes,  generation
                          music                   

  Week 4                  Benchmark videos and    Beta-ready
                          private beta            Idea-to-Video
                          preparation             

  Weeks 5--6              Private beta, feedback, Validated first engine
                          cost measurement        

  Weeks 7--8              Credit accounting,      Controlled paid launch
                          billing, monitoring,    foundation
                          deployment hardening    

  Weeks 9--10             Editor ingest,          Editor technical
                          transcription, visual   foundation
                          analysis, edit plan     

  Weeks 11--12            Auto Mode MVP and       First editor workflow
                          render integration      

  Weeks 13--14            Editor benchmarks and   Validated editor Auto
                          controlled beta         Mode

  Weeks 15--16            Review Mode and         Creator-controlled
                          efficient re-rendering  editor

  Later                   Unified experience and  One Visay platform
                          scaling                 
  -----------------------------------------------------------------------

Do not begin the next phase just because its calendar window has
arrived. Move forward when the previous phase's acceptance criteria are
met.

------------------------------------------------------------------------

## 6. Definition of done for every phase

A phase is complete only when:

1.  The implementation is committed and documented.
2.  Relevant automated tests pass.
3.  Existing regression coverage has not been silently weakened.
4.  Real workflows have been tested, not only isolated functions.
5.  Security and user-data ownership have been checked.
6.  Failure and retry behavior is understood.
7.  Performance and cost are measured where relevant.
8.  Known limitations are documented.
9.  The feature is either released behind an appropriate access control
    or explicitly kept out of production.

------------------------------------------------------------------------

## 7. Immediate next actions

Work on these before starting new feature development:

1.  Review and commit the current uncommitted changes.
2.  Secure `/api/storage` with authentication and per-user ownership
    checks.
3.  Remove the default JWT secret and hash stored refresh tokens.
4.  Reconcile refresh-token expiry between configuration and database.
5.  Replace the silent `mock` TTS default with an explicit configured
    provider or a clear setup failure.
6.  Validate Chrome at startup alongside FFmpeg.
7.  Triage the eight failing test suites, beginning with pipeline error
    handling and shared resource behavior.
8.  Run complete network-enabled generation tests and inspect the actual
    videos.
9.  Fix Edge TTS word-timing propagation into captions.
10. Measure generation cost and render performance before finalizing
    subscription credits.

**Near-term product decision:** Finish and validate Idea-to-Video first.
Keep the Intelligent Video Editor in the roadmap and begin its
foundation after the first engine is secure, reliable, and ready for
controlled beta. Build Auto Mode before Review Mode.
