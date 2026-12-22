'use strict';

process.env.VPOS_TTS_PROVIDER = process.env.VPOS_TTS_PROVIDER || 'mock';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { renderTextCardClip, wrap } = require('./textcard.renderer');

const log = { debug() {}, info() {}, warn() {}, error() {} };
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

describe('wrap', () => {
  it('wraps to max chars and truncates with an ellipsis past maxLines', () => {
    expect(wrap('one two three four', 9, 5)).toEqual(['one two', 'three', 'four']);
    const w = wrap('aaa bbb ccc ddd eee fff', 7, 2);
    expect(w).toHaveLength(2);
    expect(w[1].endsWith('…')).toBe(true);
  });
  it('handles empty input', () => {
    expect(wrap('', 10, 3)).toEqual([]);
  });
});

(hasFfmpeg ? describe : describe.skip)('renderTextCardClip (real FFmpeg)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-tc-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const probe = (f) => {
    const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
      'stream=width,height,codec_name,pix_fmt:format=duration', '-of', 'json', f], { encoding: 'utf8' });
    const j = JSON.parse(r.stdout);
    return { ...j.streams[0], duration: parseFloat(j.format.duration) };
  };
  const meanLuma = (f, t) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
      { maxBuffer: 64 * 1024 * 1024 });
    let sum = 0; for (const v of r.stdout) sum += v; return sum / r.stdout.length;
  };

  it('renders landscape at the exact requested duration and format, and the text animates in', async () => {
    const out = path.join(dir, 'land.mp4');
    await renderTextCardClip({ headline: 'Roman Legions Marching', subline: 'They marched across the world.', palette: {} }, 3, out, log, 640, 360, 30);
    const p = probe(out);
    expect(p).toMatchObject({ width: 640, height: 360, codec_name: 'h264', pix_fmt: 'yuv420p' });
    expect(p.duration).toBeGreaterThan(2.9);
    expect(p.duration).toBeLessThan(3.2);
    expect(meanLuma(out, 2.5)).toBeGreaterThan(meanLuma(out, 0) + 1); // text faded in
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.txt'))).toEqual([]); // temp files cleaned
  });

  it('renders portrait and survives hostile punctuation (quotes, %{}, colons, backslashes, quotes)', async () => {
    const out = path.join(dir, 'port.mp4');
    await renderTextCardClip(
      { headline: `It's 5:00 "quoted" 100% sure \\ ' ; , [x]`, subline: 'Sub %{bad} \\n and: ok, \'single\'', palette: {} },
      2, out, log, 360, 640, 30,
    );
    expect(probe(out)).toMatchObject({ width: 360, height: 640 });
  });

  it('works with no subline', async () => {
    const out = path.join(dir, 'nosub.mp4');
    await renderTextCardClip({ headline: 'Just A Headline', subline: '', palette: {} }, 1.5, out, log, 320, 180, 30);
    expect(fs.existsSync(out)).toBe(true);
  });
});
