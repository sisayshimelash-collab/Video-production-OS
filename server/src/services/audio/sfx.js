'use strict';

/**
 * Sound design - whooshes on transitions, hits on flashes / shakes / numbers, ticks on fast cuts.
 * Everything is synthesized here (no sample files, no licences): filtered noise sweeps and sine thumps are
 * mixed into one mono WAV at the exact times the picture changes, then laid under the finished video's audio.
 *
 *   planSfxEvents(scenes)                -> [{ t, kind: 'whoosh'|'hit'|'tick'|'thud', level }]
 *   writeSfxWav(events, seconds, path)   -> writes 44.1 kHz mono 16-bit WAV
 *   mixSfxIntoVideo(video, wav, gain, log)  re-muxes in place (video stream copied)
 *
 * Event times come from the same plan the renderer uses (shot boundaries, transition kinds, fx, motion clips),
 * so the sound lands on the visual, not near it.
 */

const fs = require('fs');
const { runFFmpeg } = require('../video/ffmpeg.helper');
const { hashS } = require('../editing/edit-style');

const SR = 44100;

// ─── synthesis ────────────────────────────────────────────────────────────────

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s / 4294967296) * 2 - 1; }; }

/** Noise swept through a band-pass (state-variable filter); peaks at ~65% of the length. */
function whoosh(level, seed = 1, dur = 0.5) {
  const n = Math.round(dur * SR); const out = new Float32Array(n); const r = rng(seed);
  let low = 0; let band = 0;
  const q = 0.45;
  for (let i = 0; i < n; i++) {
    const x = i / n;
    const f = 350 * Math.pow(15, x);                       // 350 Hz -> 5 kHz sweep
    const fc = 2 * Math.sin(Math.PI * Math.min(0.45, f / SR));
    const input = r();
    low += fc * band; const high = input - low - q * band; band += fc * high;
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(x, 0.62))), 2); // slow rise, quick fall
    out[i] = band * env * level * 1.6;
  }
  return out;
}

/** Low thump + a short noise click. Peak at t=0. */
function hit(level, dur = 0.7, seed = 7) {
  const n = Math.round(dur * SR); const out = new Float32Array(n); const r = rng(seed);
  let phase = 0; let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 42 + 110 * Math.exp(-t * 14);
    phase += (2 * Math.PI * f) / SR;
    const body = Math.sin(phase) * Math.exp(-t * 5.5);
    lp += 0.25 * (r() - lp);
    const click = lp * Math.exp(-t * 60) * 0.7;
    out[i] = (body + click) * level;
  }
  return out;
}

function tick(level, seed = 3) {
  const n = Math.round(0.07 * SR); const out = new Float32Array(n); const r = rng(seed);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; const x = r(); const hp = x - prev; prev = x;
    out[i] = (hp * 0.5 + Math.sin(2 * Math.PI * 1800 * t) * 0.3) * Math.exp(-t * 70) * level;
  }
  return out;
}

const SAMPLE = {
  whoosh: (e, i) => ({ buf: whoosh(e.level, 11 + i), lead: 0.65 * 0.5 }),   // peak lands on the cut
  hit: (e, i) => ({ buf: hit(e.level, 0.7, 5 + i), lead: 0 }),
  thud: (e, i) => ({ buf: hit(e.level * 0.8, 0.35, 9 + i), lead: 0 }),
  tick: (e, i) => ({ buf: tick(e.level, 3 + i), lead: 0 }),
};

function mixEvents(events, seconds) {
  const total = Math.max(1, Math.ceil(seconds * SR));
  const mix = new Float32Array(total);
  events.forEach((e, i) => {
    const make = SAMPLE[e.kind]; if (!make) return;
    const { buf, lead } = make(e, i);
    const start = Math.round((e.t - lead) * SR);
    for (let k = 0; k < buf.length; k++) { const p = start + k; if (p >= 0 && p < total) mix[p] += buf[k]; }
  });
  // soft limiter so stacked events never clip
  for (let i = 0; i < total; i++) mix[i] = Math.tanh(mix[i] * 1.1) * 0.95;
  return mix;
}

function writeSfxWav(events, seconds, outPath) {
  const mix = mixEvents(events, seconds);
  const data = Buffer.alloc(mix.length * 2);
  for (let i = 0; i < mix.length; i++) data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(mix[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(outPath, Buffer.concat([h, data]));
  return outPath;
}

// ─── planning ─────────────────────────────────────────────────────────────────

const SLIDEY = /^(slide|smooth|wipe|circle|radial|zoom|pixel|hblur)/;

/** Where sound goes. Pure - scenes in order, times in seconds on the final timeline. */
function planSfxEvents(scenes) {
  const events = [];
  let offset = 0;
  scenes.forEach((scene, si) => {
    const sx = scene.sfxStyle;
    const dur = Number(scene.actualDuration) || 0;
    if (sx && sx.enabled !== false) {
      const idx = scene.index ?? si;
      const add = (t, kind, level) => { if (level > 0.01 && t >= 0 && t <= offset + dur) events.push({ t, kind, level }); };
      // scene change
      if (si > 0 && sx.whoosh && hashS(scene.fxSeed, 'sw', idx) < sx.sceneWhooshShare) add(offset, 'whoosh', 0.55 * sx.level);
      const shots = Array.isArray(scene.shots) ? scene.shots : [];
      shots.forEach((shot, k) => {
        const start = offset + (shot.start ?? 0);
        const fx = shot.fx || {};
        const asset = shot.assets && shot.assets[0];
        if (k > 0) {
          const prev = shots[k - 1].transitionOut;
          if (prev) {
            if (prev.kind === 'punchy') { if (sx.whoosh) add(start, 'whoosh', 0.8 * sx.level); }
            else if (prev.kind === 'soft' && SLIDEY.test(prev.name)) { if (sx.whoosh) add(start, 'whoosh', 0.4 * sx.level); }
            else if (prev.kind === 'cut' && sx.tick && (scene.energy === 'burst' || si === 0 || hashS(scene.fxSeed, 'tk', idx, k) < 0.3)) add(start, 'tick', 0.5 * sx.level);
          }
        }
        if (fx.flash && sx.hit) add(start, 'hit', 0.9 * sx.level);
        else if (fx.shake && sx.hit) add(start, 'hit', 0.7 * sx.level);
        else if (fx.punch >= 0.1 && sx.hit) add(start + 0.04, 'thud', 0.6 * sx.level);
        const card = shot.overlay && shot.overlay.template ? { template: shot.overlay.template } : (asset && asset.source === 'motion_3d' ? asset : null);
        if (card) {
          const d = shot.duration || 2;
          if (card.template === 'photo3d' && sx.whoosh) add(start + 0.1, 'whoosh', 0.55 * sx.level);
          if (card.template === 'stat3d' && sx.hit) { add(start, 'whoosh', 0.5 * sx.level); add(start + Math.min(d * 0.6, 1.6), 'hit', 0.9 * sx.level); }
          if (card.template === 'kinetic_title' && sx.tick) [0.1, 0.16, 0.22, 0.28, 0.34].forEach((p) => add(start + p * (d + 0.5), 'tick', 0.6 * sx.level));
          if (card.template === 'kinetic_title' && sx.hit) add(start + 0.18 * (d + 0.5), 'thud', 0.6 * sx.level);
        }
      });
      // explainer card over the scene: a soft whoosh as it slides in, a tick for each row/icon beat
      if (scene.sceneOverlay && sx.whoosh) {
        add(offset + 0.05, 'whoosh', 0.45 * sx.level);
        if (sx.tick) [0.2, 0.34, 0.48].forEach((p) => add(offset + p * Math.min(dur, 7), 'tick', 0.45 * sx.level));
        if (sx.hit) add(offset + 0.62 * Math.min(dur, 7), 'thud', 0.4 * sx.level);
      }
      // unsplit scene that is a 3D card
      const a0 = scene.assets && scene.assets[0];
      if (!shots.length && a0 && a0.source === 'motion_3d' && sx.hit) {
        add(offset, 'whoosh', 0.5 * sx.level);
        add(offset + Math.min(dur * 0.6, 1.6), 'hit', 0.9 * sx.level);
      }
      // closing sting: one soft low hit as the last word lands, just before the end hold
      if (si === scenes.length - 1 && sx.hit) add(offset + dur, 'thud', 0.45 * sx.level);
    }
    offset += dur;
  });
  return thin(events);
}

/** Never let sounds pile up: same kind within 0.12s collapses, and at most ~4 events per second. */
function thin(events) {
  const sorted = [...events].sort((a, b) => a.t - b.t || b.level - a.level);
  const out = []; const lastByKind = {};
  for (const e of sorted) {
    if (lastByKind[e.kind] != null && e.t - lastByKind[e.kind] < 0.12) continue;
    const recent = out.filter((o) => e.t - o.t < 1).length;
    if (recent >= 4) continue;
    out.push(e); lastByKind[e.kind] = e.t;
  }
  return out;
}

// ─── mixing ───────────────────────────────────────────────────────────────────

/** Lay the SFX track under the video's existing audio. Video stream is copied; file replaced in place. */
async function mixSfxIntoVideo(videoPath, wavPath, gain, log) {
  const tmp = `${videoPath}.sfx.mp4`;
  const g = Math.max(0.05, Math.min(2, Number(gain) || 0.8));
  await runFFmpeg([
    '-y', '-i', videoPath, '-i', wavPath,
    '-filter_complex',
    `[0:a]aformat=sample_rates=44100:channel_layouts=stereo[a0];[1:a]volume=${g},aformat=sample_rates=44100:channel_layouts=stereo[a1];` +
    `[a0][a1]amix=inputs=2:duration=first:dropout_transition=0:weights='1 1',volume=2,alimiter=limit=0.95[aout]`,
    '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp,
  ], log);
  fs.renameSync(tmp, videoPath);
}

module.exports = { planSfxEvents, writeSfxWav, mixSfxIntoVideo, mixEvents, thin, SR };
