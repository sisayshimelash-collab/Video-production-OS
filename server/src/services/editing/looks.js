'use strict';

/**
 * Looks - a colour/texture treatment applied to a whole scene's picture (stock footage only; cards and
 * source screenshots keep their own look). Each look is one FFmpeg filter chain, so it costs one cheap pass.
 *
 *   resolveLook(style, seed)  -> look id ('' = none), chosen once per script so the whole video matches
 *   lookFilter(id, w, h)      -> filter chain ('' for none / unknown)
 *
 * Filters are deliberately mild: they must not hurt caption contrast or hide the picture.
 */

const LOOKS = {
  // warm highlights, cool shadows
  teal_orange: () => 'colorbalance=rs=-0.06:gs=-0.02:bs=0.08:rh=0.08:gh=0.02:bh=-0.08,eq=contrast=1.06:saturation=1.1',
  warm: () => 'colorbalance=rs=0.05:bs=-0.05:rh=0.06:bh=-0.06,eq=saturation=1.05',
  cool: () => 'colorbalance=rs=-0.04:bs=0.06:rh=-0.04:bh=0.06,eq=saturation=0.95',
  // faded blacks, lower saturation: a "film" feel
  faded_film: () => 'curves=all=0/0.06 1/0.94,eq=saturation=0.88:contrast=1.04',
  // punchy, slightly desaturated documentary contrast
  bleach: () => 'eq=contrast=1.14:saturation=0.8:gamma=0.97',
  mono_tint: () => 'hue=s=0.25,eq=contrast=1.08',
  // lo-fi: chroma shift + scanlines + noise
  vhs: (w, h) => `noise=alls=10:allf=t,rgbashift=rh=-2:bh=2,eq=saturation=1.15:contrast=1.04,geq=lum='lum(X,Y)*(0.94+0.06*sin(Y*3.14159))':cb='cb(X,Y)':cr='cr(X,Y)'`,
  // soft bloom: a blurred copy screened over the picture
  glow: () => 'format=gbrp,split[a][b];[b]gblur=sigma=18[bl];[a][bl]blend=all_mode=screen:all_opacity=0.18',
  grain: () => 'noise=alls=7:allf=t',
  vignette: () => 'vignette=PI/5',
};

const LOOK_IDS = Object.keys(LOOKS);

// which looks suit which edit style (first = default pick weight order)
const STYLE_LOOKS = {
  documentary: ['teal_orange', 'bleach', 'faded_film', 'cool'],
  kinetic: ['teal_orange', 'glow', 'bleach'],
  cinematic: ['teal_orange', 'faded_film', 'warm', 'glow'],
  explainer: ['cool', 'warm'],
  calm: ['warm', 'faded_film'],
};

/** One look per script (stable on re-render). `explicit` (a valid id, or 'none') beats the style's own pick. */
function resolveLook(style, seed = '', explicit = '') {
  const e = String(explicit || '').toLowerCase();
  if (e === 'none' || e === 'off') return '';
  if (e && LOOKS[e]) return e;
  if (!style || !STYLE_LOOKS[style.id]) return '';
  const list = STYLE_LOOKS[style.id];
  const { hashS, pickFrom } = require('./edit-style');
  return pickFrom(list, hashS(seed, 'look'));
}

function lookFilter(id, w = 1920, h = 1080) {
  const f = LOOKS[id];
  return f ? f(w, h) : '';
}

/** Ids a user may pass (Settings / env). */
const looksList = () => ['none', ...LOOK_IDS];

module.exports = { LOOKS, LOOK_IDS, STYLE_LOOKS, resolveLook, lookFilter, looksList };
