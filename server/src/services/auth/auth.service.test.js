'use strict';

const jwt = require('jsonwebtoken');

const mockExecuted = [];
let mockSessions = [];
const mockConn = {
  execute: jest.fn(async (sql, params) => {
    mockExecuted.push({ sql, params });
    if (/FROM user_sessions/.test(sql) && /SELECT/.test(sql)) {
      const [hash, userId] = params;
      return [mockSessions.filter((s) => s.refresh_token === hash && String(s.user_id) === String(userId))];
    }
    if (/FROM users WHERE id/.test(sql)) return [[{ id: 7, email: 'a@b.c', username: 'u', full_name: 'U', tier: 'free' }]];
    if (/INSERT INTO user_sessions/.test(sql)) { mockSessions.push({ user_id: params[0], refresh_token: params[1], expires_at: params[4] }); return [{}]; }
    if (/DELETE FROM user_sessions/.test(sql)) { mockSessions = mockSessions.filter((s) => s.refresh_token !== params[0]); return [{}]; }
    return [[]];
  }),
  end: jest.fn(async () => {}),
};
jest.mock('mysql2/promise', () => ({ createConnection: async () => mockConn }));
jest.mock('../../config', () => ({
  mysql: {}, jwt: { secret: 'x'.repeat(40), expiresIn: '15m', refreshExpiresIn: '30d' },
}));

const auth = require('./auth.service');

beforeEach(() => { mockSessions = []; mockExecuted.length = 0; });

describe('refresh tokens', () => {
  const mint = (type = 'refresh', expiresIn = '30d') => jwt.sign({ userId: 7, type }, 'x'.repeat(40), { expiresIn });

  it('hashToken is a stable sha-256 hex digest', () => {
    expect(auth.hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('refreshExpiry follows the token exp (30 days here, not a fixed 7)', () => {
    const days = (auth.refreshExpiry(mint()).getTime() - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(29.9); expect(days).toBeLessThan(30.1);
  });

  it('rotating stores only digests and never the raw token', async () => {
    const t = mint();
    mockSessions.push({ user_id: 7, refresh_token: auth.hashToken(t), expires_at: new Date(Date.now() + 1e6) });
    const out = await auth.refreshAccessToken(t);
    expect(out.accessToken).toBeTruthy(); expect(out.refreshToken).toBeTruthy();
    for (const e of mockExecuted) expect(JSON.stringify(e.params)).not.toContain(t);
    expect(mockSessions).toHaveLength(1);
    expect(mockSessions[0].refresh_token).toBe(auth.hashToken(out.refreshToken));
    expect(mockSessions[0].refresh_token).not.toBe(out.refreshToken);
  });

  it('a rotated (already used) token is rejected', async () => {
    const t = mint();
    mockSessions.push({ user_id: 7, refresh_token: auth.hashToken(t), expires_at: new Date(Date.now() + 1e6) });
    await auth.refreshAccessToken(t);
    await expect(auth.refreshAccessToken(t)).rejects.toThrow(/Invalid or expired/);
  });

  it('rejects an access token used as a refresh token', async () => {
    const t = mint('access');
    mockSessions.push({ user_id: 7, refresh_token: auth.hashToken(t), expires_at: new Date(Date.now() + 1e6) });
    await expect(auth.refreshAccessToken(t)).rejects.toThrow(/Invalid or expired/);
  });

  it('rejects an expired, malformed or foreign-signed token', async () => {
    await expect(auth.refreshAccessToken(mint('refresh', '-10s'))).rejects.toThrow();
    await expect(auth.refreshAccessToken('not.a.jwt')).rejects.toThrow();
    await expect(auth.refreshAccessToken(jwt.sign({ userId: 7, type: 'refresh' }, 'other-secret'))).rejects.toThrow();
  });

  it('rejects a token that belongs to another user\'s session row', async () => {
    const t = mint();
    mockSessions.push({ user_id: 8, refresh_token: auth.hashToken(t), expires_at: new Date(Date.now() + 1e6) });
    await expect(auth.refreshAccessToken(t)).rejects.toThrow(/Invalid or expired/);
  });

  it('logout deletes the session by digest', async () => {
    const t = mint();
    mockSessions.push({ user_id: 7, refresh_token: auth.hashToken(t), expires_at: new Date(Date.now() + 1e6) });
    await auth.logout(t);
    expect(mockSessions).toHaveLength(0);
    await expect(auth.refreshAccessToken(t)).rejects.toThrow();
  });
});
