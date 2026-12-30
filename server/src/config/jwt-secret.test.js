'use strict';

const load = (env) => {
  jest.resetModules();
  const saved = { ...process.env };
  Object.assign(process.env, { VPOS_TTS_PROVIDER: 'mock' }, env);
  for (const k of Object.keys(env)) if (env[k] === undefined) delete process.env[k];
  try { return require('./index'); } finally { process.env = saved; }
};
const strong = 'k'.repeat(48);

describe('JWT_SECRET hardening', () => {
  it('production refuses to start with no secret, the default, a placeholder or a short one', () => {
    for (const secret of [undefined, 'your-secret-key-change-in-production', 'your-super-secret-jwt-key-change-this-in-production-make-it-long-and-random', 'short']) {
      expect(() => load({ NODE_ENV: 'production', JWT_SECRET: secret })).toThrow(/JWT_SECRET/);
    }
  });
  it('production starts with a long random secret', () => {
    expect(load({ NODE_ENV: 'production', JWT_SECRET: strong }).jwt.secret).toBe(strong);
  });
  it('development and test still start with the placeholder', () => {
    expect(() => load({ NODE_ENV: 'test', JWT_SECRET: undefined })).not.toThrow();
  });
});
