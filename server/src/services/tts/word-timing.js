'use strict';

/**
 * Per-word timings for captions and the shot planner (`scene.words` = [{ text, start, end }], seconds,
 * scene-relative, ONE entry per whitespace token of scene.text).
 *
 * Two sources, best first:
 *   1. the provider's own word timings (Edge TTS parses them from its VTT)      fromProviderTimings
 *   2. no timings (Fish Audio): find the real pauses in the audio with FFmpeg's
 *      silencedetect and pin the script's sentence/comma boundaries to them,
 *      spreading the words between pauses by their length                        fromSilences
 * Neither is forced alignment: they are marked `source` so nothing claims frame-accurate sync. If neither
 * applies the caller keeps the old length-weighted estimate.
 */

const { execFile } = require('child_process');

const tokensOf = (text) => String(text || '').trim().split(/\s+/).filter(Boolean);
const lenOf = (t) => Math.max(2, String(t).replace(/[^\p{L}\p{N}]/gu, '').length);
const SENTENCE_END = /[.!?…]["')\]]*$/;
const CLAUSE_END = /[,;:—–]["')\]]*$/;

/** Piecewise-linear time for a fraction of the spoken characters. `side` picks start/end at word joins. */
function fromProviderTimings(text, timings, duration) {
  const tokens = tokensOf(text);
  const spoken = (Array.isArray(timings) ? timings : [])
    .map((t) => ({ w: String(t.word || t.text || ''), s: Number(t.startTime ?? t.start), e: Number(t.endTime ?? t.end) }))
    .filter((t) => t.w && Number.isFinite(t.s) && Number.isFinite(t.e) && t.e >= t.s);
  if (!tokens.length || spoken.length < Math.max(1, Math.floor(tokens.length * 0.5))) return null;
  const clamp = (x) => Math.min(duration, Math.max(0, x));

  // same count: trust them one to one
  if (spoken.length === tokens.length) {
    return tokens.map((t, i) => ({ text: t, start: clamp(spoken[i].s), end: clamp(Math.max(spoken[i].e, spoken[i].s)) }));
  }

  // different count (the voice text was preprocessed): map by character position across the spoken words
  const cum = []; let total = 0;
  for (const sp of spoken) { total += lenOf(sp.w); cum.push(total); }
  const timeAt = (f, side) => {
    const x = f * total;
    for (let k = 0; k < spoken.length; k++) {
      const lo = k ? cum[k - 1] : 0;
      const hi = cum[k];
      const inside = side === 'start' ? (x >= lo && x < hi) : (x > lo && x <= hi);
      if (inside || k === spoken.length - 1) {
        const r = hi > lo ? Math.min(1, Math.max(0, (x - lo) / (hi - lo))) : 0;
        return spoken[k].s + r * (spoken[k].e - spoken[k].s);
      }
    }
    return spoken[spoken.length - 1].e;
  };
  const tw = tokens.map(lenOf); const tt = tw.reduce((a, b) => a + b, 0); let acc = 0;
  return tokens.map((t, i) => {
    const f0 = acc / tt; acc += tw[i]; const f1 = acc / tt;
    const start = clamp(timeAt(f0, 'start')); const end = clamp(Math.max(timeAt(f1, 'end'), start));
    return { text: t, start, end };
  });
}

/** Runs silencedetect and returns [{ start, end }] (end null when the silence runs to the end of the file). */
function detectSilences(ffmpegPath, audioPath, { noiseDb = -35, minSeconds = 0.18 } = {}) {
  return new Promise((resolve) => {
    execFile(ffmpegPath, ['-hide_banner', '-nostats', '-i', audioPath, '-af', `silencedetect=noise=${noiseDb}dB:d=${minSeconds}`, '-f', 'null', '-'],
      { timeout: 60000, maxBuffer: 4 << 20, windowsHide: true }, (err, _out, stderr) => {
        if (err && !stderr) return resolve(null);
        const out = []; let cur = null;
        for (const line of String(stderr).split('\n')) {
          const a = line.match(/silence_start:\s*(-?[\d.]+)/);
          const b = line.match(/silence_end:\s*(-?[\d.]+)/);
          if (a) cur = { start: Math.max(0, parseFloat(a[1])), end: null };
          if (b && cur) { cur.end = parseFloat(b[1]); out.push(cur); cur = null; }
        }
        if (cur) out.push(cur);
        resolve(out);
      });
  });
}

/**
 * Words placed by the real pauses in the audio. `silences` from detectSilences. Returns null when the audio
 * has no usable speech span.
 */
function fromSilences(text, duration, silences) {
  const tokens = tokensOf(text);
  if (!tokens.length || !(duration > 0)) return null;
  const sil = (silences || []).map((s) => ({ start: s.start, end: s.end == null ? duration : Math.min(duration, s.end) })).filter((s) => s.end > s.start);

  // leading / trailing pads are not speech
  let speechStart = 0; let speechEnd = duration;
  const first = sil[0];
  if (first && first.start <= 0.06) speechStart = first.end;
  const last = sil[sil.length - 1];
  if (last && last.end >= duration - 0.06) speechEnd = Math.max(speechStart, last.start);
  if (speechEnd - speechStart < 0.3) return null;
  const inner = sil.filter((s) => s.start > speechStart + 0.05 && s.end < speechEnd - 0.05);

  // expected positions of the text's own boundaries under a plain length-weighted spread
  const pause = (t) => (SENTENCE_END.test(t) ? 6 : CLAUSE_END.test(t) ? 3 : 0);
  const w = tokens.map((t) => lenOf(t) + pause(t));
  const total = w.reduce((a, b) => a + b, 0);
  const span = speechEnd - speechStart;
  const bounds = []; let acc = 0;
  tokens.forEach((t, i) => {
    acc += w[i];
    if (i < tokens.length - 1 && pause(t)) bounds.push({ i, t: speechStart + (acc / total) * span, sentence: SENTENCE_END.test(t) });
  });

  // monotonic matching of boundaries to detected pauses (DP); only pauses near where a boundary should be count
  const tol = Math.max(0.6, 0.12 * span);
  const B = bounds.length; const S = inner.length;
  const mid = inner.map((s) => (s.start + s.end) / 2);
  const INF = 1e9; const SKIP = 1;
  const dp = Array.from({ length: B + 1 }, () => new Array(S + 1).fill(INF)); const from = Array.from({ length: B + 1 }, () => new Array(S + 1).fill(null));
  dp[0][0] = 0;
  for (let i = 0; i <= B; i++) {
    for (let j = 0; j <= S; j++) {
      const here = dp[i][j]; if (here >= INF) continue;
      if (i < B && here + SKIP < dp[i + 1][j]) { dp[i + 1][j] = here + SKIP; from[i + 1][j] = 'b'; }
      if (j < S && here + SKIP < dp[i][j + 1]) { dp[i][j + 1] = here + SKIP; from[i][j + 1] = 's'; }
      if (i < B && j < S) {
        const d = Math.abs(bounds[i].t - mid[j]);
        if (d <= tol) {
          const c = here + (d / tol) * (bounds[i].sentence ? 0.4 : 0.8);
          if (c < dp[i + 1][j + 1]) { dp[i + 1][j + 1] = c; from[i + 1][j + 1] = 'm'; }
        }
      }
    }
  }
  const anchors = []; // { token, sil }
  for (let i = B, j = S; i > 0 || j > 0;) {
    const f = from[i][j];
    if (f === 'm') { anchors.push({ token: bounds[i - 1].i, sil: inner[j - 1] }); i--; j--; } else if (f === 'b') i--; else if (f === 's') j--; else break;
  }
  anchors.reverse();

  // spread tokens inside each stretch between pauses by length (pause weight only where no pause was found)
  const matched = new Set(anchors.map((a) => a.token));
  const wt = tokens.map((t, i) => lenOf(t) + (matched.has(i) ? 0 : pause(t)));
  const out = new Array(tokens.length);
  let from_ = 0; let tStart = speechStart;
  const stretches = anchors.map((a) => ({ last: a.token, end: a.sil.start, next: a.sil.end }));
  stretches.push({ last: tokens.length - 1, end: speechEnd, next: null });
  for (const st of stretches) {
    const idx = []; for (let i = from_; i <= st.last; i++) idx.push(i);
    const sum = idx.reduce((a, i) => a + wt[i], 0) || 1; let cur = tStart;
    for (const i of idx) { const e = cur + ((st.end - tStart) * wt[i]) / sum; out[i] = { text: tokens[i], start: cur, end: e }; cur = e; }
    from_ = st.last + 1; tStart = st.next == null ? st.end : st.next;
  }
  return out;
}

/**
 * Best available words for a scene: provider timings, else silence-anchored, else null (caller estimates).
 * `source` is returned alongside so callers and logs can say how exact the timing is.
 */
async function buildSceneWords({ text, duration, timings, audioPath, ffmpegPath = 'ffmpeg', detect = detectSilences }) {
  const real = fromProviderTimings(text, timings, duration);
  if (real) return { words: real, source: 'provider' };
  if (!audioPath) return null;
  const silences = await detect(ffmpegPath, audioPath);
  if (!silences) return null;
  const words = fromSilences(text, duration, silences);
  return words ? { words, source: 'silence' } : null;
}

module.exports = { fromProviderTimings, fromSilences, detectSilences, buildSceneWords, tokensOf };
