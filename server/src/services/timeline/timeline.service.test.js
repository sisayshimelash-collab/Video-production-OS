'use strict';

const { buildTimeline, validateTimeline } = require('./timeline.service');

const mode = {
  id: 'documentary',
  resolution: { width: 1920, height: 1080 },
  fps: 30,
  visual: { transitionStyle: 'crossfade', transitionDuration: 0.8 },
  captions: { enabled: true, placement: 'bottom', animationStyle: 'word_by_word' },
};

const scenes = [
  { index: 0, text: 'First scene.', actualDuration: 4.2, audioPath: '/a0.mp3', visualPrompt: 'sunrise',
    assets: [{ type: 'image', localPath: '/i0.jpg', source: 'pexels', panEffect: true }] },
  { index: 1, text: 'Second scene.', actualDuration: 5.8, audioPath: '/a1.mp3',
    assets: [{ type: 'video', localPath: '/v1.mp4', source: 'pexels', speed: 1.5 }] },
  { index: 2, text: 'Chart.', actualDuration: 3, audioPath: '/a2.mp3',
    assets: [{ type: 'primitive', primitive: { kind: 'stat_card' } }] },
  { index: 3, text: 'No asset.', actualDuration: 2 },
];

describe('buildTimeline', () => {
  const t = buildTimeline(scenes, { jobId: 'j1', modeConfig: mode, musicConfig: { path: '/m.mp3', volume: 0.2 } });

  it('builds contiguous scenes with correct totals', () => {
    expect(t.scenes.map((s) => s.start)).toEqual([0, 4.2, 10, 13]);
    expect(t.meta.duration).toBe(15);
    expect(t.meta).toMatchObject({ jobId: 'j1', width: 1920, height: 1080, fps: 30, videoMode: 'documentary' });
    expect(t.audio.music.path).toBe('/m.mp3');
  });

  it('derives visual types and motion', () => {
    expect(t.scenes[0].visual).toMatchObject({ type: 'stock_image', motion: { type: 'ken_burns' }, query: 'sunrise' });
    expect(t.scenes[1].visual).toMatchObject({ type: 'stock_video', video: { speed: 1.5 } });
    expect(t.scenes[2].visual.type).toBe('primitive');
    expect(t.scenes[3].visual.type).toBe('none');
  });

  it('maps caption style from the mode', () => {
    expect(t.scenes[0].captions).toMatchObject({ enabled: true, style: 'karaoke' });
  });

  it('passes validation', () => {
    expect(validateTimeline(t)).toEqual({ valid: true, errors: [] });
  });
});

describe('validateTimeline', () => {
  const good = () => buildTimeline(scenes, { modeConfig: mode });

  it('rejects non-objects and empty scenes', () => {
    expect(validateTimeline(null).valid).toBe(false);
    expect(validateTimeline({ version: 1, meta: { width: 1, height: 1, fps: 1 }, scenes: [] }).valid).toBe(false);
  });

  it('detects gaps/overlaps, bad types and wrong totals', () => {
    const t = good();
    t.scenes[1].start = 5;
    t.scenes[2].visual.type = 'hologram';
    t.scenes[0].captions.style = 'rainbow';
    t.meta.duration = 99;
    const { valid, errors } = validateTimeline(t);
    expect(valid).toBe(false);
    expect(errors.join('\n')).toMatch(/scenes\[1\]\.start/);
    expect(errors.join('\n')).toMatch(/scenes\[2\]\.visual\.type/);
    expect(errors.join('\n')).toMatch(/scenes\[0\]\.captions\.style/);
    expect(errors.join('\n')).toMatch(/meta\.duration/);
  });

  it('validates word timings when present', () => {
    const t = good();
    t.scenes[0].narration.words = [{ text: 'x', start: 2, end: 1 }];
    expect(validateTimeline(t).valid).toBe(false);
  });
});
