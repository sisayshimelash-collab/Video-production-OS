'use strict';
// Runs recordMotionClip in a plain Node process (Jest cannot load the ESM-only puppeteer).
process.env.VPOS_TTS_PROVIDER = process.env.VPOS_TTS_PROVIDER || 'mock';
const { recordMotionClip } = require('./motion-recorder');
recordMotionClip(JSON.parse(process.argv[2]))
  .then((r) => { process.stdout.write(`\n@@${JSON.stringify({ ok: true, ...r })}`); process.exit(0); })
  .catch((e) => { process.stdout.write(`\n@@${JSON.stringify({ ok: false, code: e.code || null, message: e.message })}`); process.exit(0); });
