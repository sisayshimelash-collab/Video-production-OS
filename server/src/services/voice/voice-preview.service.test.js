'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.VPOS_STORAGE_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-prev-'));
process.env.VPOS_TTS_PROVIDER = 'mock';

const { getVoicePreview, cachePath } = require('./voice-preview.service');
const { listCatalog, isBuiltinVoice, defaultFishVoice, EDGE_VOICES, FISH_VOICES } = require('./voice-catalog');

function fakeProvider() {
  const calls = [];
  return {
    calls,
    async generateAudio(text, dest, opts) {
      calls.push({ text, opts });
      await new Promise((r) => setTimeout(r, 20));
      const out = dest.replace(/\.\w+$/, '.mp3');
      fs.writeFileSync(out, Buffer.from('ID3fakeaudio'));
      return { audioPath: out };
    },
  };
}

describe('voice catalog', () => {
  it('lists both providers with unique ids', () => {
    const cat = listCatalog();
    expect(cat.map((g) => g.provider)).toEqual(['edge-tts', 'fish-audio']);
    const ids = cat.flatMap((g) => g.voices.map((v) => v.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(EDGE_VOICES.length).toBeGreaterThan(0);
    expect(FISH_VOICES.length).toBeGreaterThan(0);
  });
  it('validates ids per provider (no cross-provider ids)', () => {
    expect(isBuiltinVoice('edge-tts', 'en-US-BrianNeural')).toBe(true);
    expect(isBuiltinVoice('fish-audio', 'en-US-BrianNeural')).toBe(false);
    expect(isBuiltinVoice('edge-tts', FISH_VOICES[0].id)).toBe(false);
  });
  it('default Fish voice per preset always belongs to the catalog', () => {
    for (const p of ['history', 'true_crime', 'motivation', 'finance', 'general', 'nope']) {
      expect(isBuiltinVoice('fish-audio', defaultFishVoice(p))).toBe(true);
    }
  });
});

describe('getVoicePreview', () => {
  it('generates once, then serves from cache', async () => {
    const prov = fakeProvider();
    const a = await getVoicePreview('fish-audio', 'voice-A', { provider: prov });
    const b = await getVoicePreview('fish-audio', 'voice-A', { provider: prov });
    expect(a).toBe(b);
    expect(a).toBe(cachePath('fish-audio', 'voice-A'));
    expect(fs.existsSync(a)).toBe(true);
    expect(prov.calls).toHaveLength(1);
    expect(prov.calls[0].opts.voiceModel).toBe('voice-A');
  });

  it('de-duplicates concurrent requests for the same voice', async () => {
    const prov = fakeProvider();
    const [x, y, z] = await Promise.all([
      getVoicePreview('edge-tts', 'voice-B', { provider: prov }),
      getVoicePreview('edge-tts', 'voice-B', { provider: prov }),
      getVoicePreview('edge-tts', 'voice-B', { provider: prov }),
    ]);
    expect(new Set([x, y, z]).size).toBe(1);
    expect(prov.calls).toHaveLength(1);
  });

  it('separate voices/providers get separate cache files', async () => {
    const prov = fakeProvider();
    const a = await getVoicePreview('edge-tts', 'v1', { provider: prov });
    const b = await getVoicePreview('fish-audio', 'v1', { provider: prov });
    expect(a).not.toBe(b);
  });

  it('propagates provider failure and leaves no partial cache file', async () => {
    const bad = { generateAudio: async () => { throw new Error('quota exceeded'); } };
    await expect(getVoicePreview('fish-audio', 'voice-bad', { provider: bad })).rejects.toThrow('quota exceeded');
    expect(fs.existsSync(cachePath('fish-audio', 'voice-bad'))).toBe(false);
    // and a later attempt can still succeed
    const ok = await getVoicePreview('fish-audio', 'voice-bad', { provider: fakeProvider() });
    expect(fs.existsSync(ok)).toBe(true);
  });

  it('rejects empty provider output', async () => {
    const empty = { generateAudio: async (t, dest) => { fs.writeFileSync(dest, ''); return { audioPath: dest }; } };
    await expect(getVoicePreview('edge-tts', 'voice-empty', { provider: empty })).rejects.toThrow('no audio');
  });
});
