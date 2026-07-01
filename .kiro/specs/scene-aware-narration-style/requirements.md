# Requirements Document

## Introduction

The Video Production OS TTS layer currently generates speech at a uniform rate and pitch for every scene, regardless of scene type or emotional weight. This feature introduces scene-aware narration: a pure mapping from the existing `visualContract` classification (already attached to each scene) to per-scene `--rate` and `--pitch` parameters for the edge-tts CLI. No new Gemini calls are made; the classification data already flows through the pipeline.

The change touches three files:
- A new pure-function module `narration-style.service.js` that derives rate/pitch from a scene's `visualContract`.
- The edge-tts provider, which is updated to accept and apply those derived parameters.
- The TTS service orchestrator, which passes `scene.visualContract` into the provider options.

## Glossary

- **TTS_Service**: The `tts.service.js` module that orchestrates audio generation for all scenes in a job.
- **Edge_TTS_Provider**: The `edge-tts.provider.js` module that spawns the edge-tts CLI subprocess.
- **Narration_Style_Service**: The new `narration-style.service.js` module containing the `getNarrationStyle` pure function.
- **visualContract**: The object attached to each scene by the Gemini enrichment stage, containing `visualPrimitive` and `emotionalPeak`.
- **visualPrimitive**: A string enum on `visualContract` with values: `stock`, `stat_card`, `quote_card`, `timeline_card`, `image_pan`.
- **emotionalPeak**: A boolean on `visualContract`; `true` means the scene is a climactic or emotionally weighted moment.
- **BASE_RATE**: The configured edge-tts `--rate` value from the environment (e.g. `+0%` or `+5%`). All adjustments are applied as offsets relative to this value.
- **NarrationStyle**: The object `{ rate: string, pitch: string }` returned by `getNarrationStyle`, ready to be passed directly to the edge-tts CLI as `--rate` and `--pitch`.
- **rate_offset**: An integer number of percentage points (pp) added to or subtracted from BASE_RATE.
- **pitch**: A signed integer in Hz passed to edge-tts CLI as e.g. `+0Hz`, `-2Hz`, `+5Hz`.

---

## Requirements

### Requirement 1: Narration Style Derivation

**User Story:** As a video producer, I want each scene's narration pacing and pitch to reflect its visual type and emotional weight, so that the final audio feels dynamic and purposeful rather than robotic.

#### Acceptance Criteria

1. THE Narration_Style_Service SHALL expose a single exported function `getNarrationStyle(scene)` that accepts a scene object and returns a `NarrationStyle` object `{ rate: string, pitch: string }`.

2. WHEN `scene.visualContract` is `null` or `undefined`, THE Narration_Style_Service SHALL return the base NarrationStyle `{ rate: BASE_RATE, pitch: "+0Hz" }` without throwing.

3. WHEN `scene.visualContract.emotionalPeak` is `true`, THE Narration_Style_Service SHALL subtract 8 percentage points from the effective rate and lower the pitch by 2 Hz relative to the adjustments that would apply from `visualPrimitive` alone.

4. WHEN `scene.visualContract.visualPrimitive` is `"stat_card"`, THE Narration_Style_Service SHALL add 3 percentage points to the rate and apply no pitch change beyond the `emotionalPeak` adjustment.

5. WHEN `scene.visualContract.visualPrimitive` is `"quote_card"`, THE Narration_Style_Service SHALL subtract 5 percentage points from the rate and raise the pitch by 2 Hz beyond the `emotionalPeak` adjustment.

6. WHEN `scene.visualContract.visualPrimitive` is `"timeline_card"`, THE Narration_Style_Service SHALL add 2 percentage points to the rate and apply no pitch change beyond the `emotionalPeak` adjustment.

7. WHEN `scene.visualContract.visualPrimitive` is `"image_pan"`, THE Narration_Style_Service SHALL subtract 3 percentage points from the rate and apply no pitch change beyond the `emotionalPeak` adjustment.

8. WHEN `scene.visualContract.visualPrimitive` is `"stock"` or any unrecognised value, THE Narration_Style_Service SHALL apply no primitive-based rate or pitch adjustment (only the `emotionalPeak` adjustment applies if set).

9. THE Narration_Style_Service SHALL clamp the final computed rate to the range `[-15%, +10%]` before formatting the output string.

10. THE Narration_Style_Service SHALL format the returned `rate` string with an explicit sign and a `%` suffix (e.g. `"+3%"`, `"-5%"`, `"+0%"`).

11. THE Narration_Style_Service SHALL format the returned `pitch` string with an explicit sign and an `Hz` suffix (e.g. `"+0Hz"`, `"-2Hz"`, `"+5Hz"`).

---

### Requirement 2: Edge-TTS Provider Integration

**User Story:** As a system integrator, I want the edge-tts CLI subprocess to receive per-scene rate and pitch arguments derived from scene classification, so that the generated MP3 reflects the intended pacing variation.

#### Acceptance Criteria

1. WHEN `options.sceneVisualContract` is provided to `generateAudio`, THE Edge_TTS_Provider SHALL call `getNarrationStyle` with a synthetic scene object `{ visualContract: options.sceneVisualContract }` to obtain a `NarrationStyle`.

2. WHEN `options.sceneVisualContract` is not provided or is falsy, THE Edge_TTS_Provider SHALL call `getNarrationStyle` with a scene object whose `visualContract` is `undefined`, resulting in the base NarrationStyle.

3. THE Edge_TTS_Provider SHALL pass the `rate` value from the derived `NarrationStyle` to the edge-tts CLI as the `--rate` argument, replacing the static `config.tts.edgeTts.rate` value.

4. THE Edge_TTS_Provider SHALL pass the `pitch` value from the derived `NarrationStyle` to the edge-tts CLI as the `--pitch` argument, appended alongside all existing CLI arguments.

5. WHEN the edge-tts CLI subprocess is spawned, THE Edge_TTS_Provider SHALL include `--pitch` in the argument list in the same positional style as `--rate` and `--volume`.

---

### Requirement 3: TTS Service Orchestration

**User Story:** As a pipeline engineer, I want the TTS service to forward each scene's visual contract to the provider, so that the narration style derivation has the classification data it needs.

#### Acceptance Criteria

1. WHEN calling `provider.generateAudio` for a scene, THE TTS_Service SHALL include `sceneVisualContract: scene.visualContract` in the options object passed to the provider.

2. WHEN `scene.visualContract` is absent (e.g. Gemini enrichment was skipped or failed), THE TTS_Service SHALL pass `sceneVisualContract: undefined` and the provider SHALL fall back to base NarrationStyle gracefully (covered by Requirement 1.2).

---

### Requirement 4: Rate Computation Correctness

**User Story:** As a quality engineer, I want the rate and pitch arithmetic to be deterministic and well-defined, so that I can predict output values from inputs and verify them in automated tests.

#### Acceptance Criteria

1. THE Narration_Style_Service SHALL parse the numeric component of BASE_RATE (stripping the `+`, `-`, and `%` characters) to compute adjustments as integers.

2. WHEN both `emotionalPeak` and a `visualPrimitive` offset apply, THE Narration_Style_Service SHALL sum both offsets before clamping.

3. WHEN the computed rate integer is zero, THE Narration_Style_Service SHALL format it as `"+0%"` (not `"-0%"` or `"0%"`).

4. WHEN the computed pitch integer is zero, THE Narration_Style_Service SHALL format it as `"+0Hz"` (not `"-0Hz"` or `"0Hz"`).
