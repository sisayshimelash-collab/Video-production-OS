'use strict';
// Runs recordSourceClip in a plain Node process (used by the tests: Jest cannot load the ESM-only puppeteer).
process.env.VPOS_TTS_PROVIDER = process.env.VPOS_TTS_PROVIDER || 'mock';
const { recordSourceClip } = require('./source-recorder');
const opts = JSON.parse(process.argv[2]);
recordSourceClip(opts)
  .then((r) => { process.stdout.write(`\n@@${JSON.stringify({ ok: true, ...r })}`); process.exit(0); })
  .catch((e) => { process.stdout.write(`\n@@${JSON.stringify({ ok: false, code: e.code || null, message: e.message })}`); process.exit(0); });
