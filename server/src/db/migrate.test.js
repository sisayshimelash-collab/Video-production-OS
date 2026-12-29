'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { splitStatements, runMigrations, status, listMigrationFiles, explainAccessError } = require('./migrate');

describe('splitStatements', () => {
  it('splits on semicolons but not inside strings, backticks or comments', () => {
    const sql = `
      -- leading comment; with semicolon
      CREATE TABLE a (x VARCHAR(10) COMMENT 'a; b', y INT); /* block; comment */
      INSERT INTO a VALUES ('it''s; fine', 1);
      INSERT INTO a VALUES ("say \\"hi;\\"", 2);
      ALTER TABLE \`we;ird\` ADD c INT
    `;
    const s = splitStatements(sql);
    expect(s).toHaveLength(4);
    expect(s[0]).toMatch(/^CREATE TABLE a/);
    expect(s[0]).toContain("'a; b'");
    expect(s[1]).toContain("'it''s; fine'");
    expect(s[3]).toContain('`we;ird`');
  });
  it('handles empty input and a missing final semicolon', () => {
    expect(splitStatements('  \n-- nothing\n')).toEqual([]);
    expect(splitStatements('SELECT 1')).toEqual(['SELECT 1']);
  });
});

describe('real migration files', () => {
  const dir = path.join(__dirname, 'migrations');
  const files = listMigrationFiles(dir);

  it('are ordered with users first and every statement parses to something non-empty', () => {
    expect(files[0]).toBe('000_create_users.sql');
    for (const f of files) {
      const stmts = splitStatements(fs.readFileSync(path.join(dir, f), 'utf8'));
      expect(stmts.length).toBeGreaterThan(0);
      for (const s of stmts) expect(s).toMatch(/^(CREATE|ALTER|INSERT|UPDATE|DELETE|DROP)\b/i);
    }
  });

  it('create each referenced table before anything references it', () => {
    const created = new Set();
    for (const f of files) {
      const sql = fs.readFileSync(path.join(dir, f), 'utf8');
      for (const m of sql.matchAll(/REFERENCES\s+`?(\w+)`?/gi)) {
        expect([...created, ...[...sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+(\w+)/gi)].map((x) => x[1])]).toContain(m[1]);
      }
      for (const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+(\w+)/gi)) created.add(m[1]);
    }
  });

  it('no migration inserts sample rows (they break fresh databases)', () => {
    for (const f of files) expect(fs.readFileSync(path.join(dir, f), 'utf8')).not.toMatch(/^\s*INSERT\b/im);
  });

  it('creates every table the models query', () => {
    const all = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
    for (const t of ['users', 'user_sessions', 'niches', 'niche_prompts', 'prompt_usage_log', 'custom_voices', 'content_library',
      'content_pillars', 'music_library', 'niche_voice_pool', 'niche_music_pool', 'scene_music_mapping', 'videos']) {
      expect(all).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${t}\\b`));
    }
  });
});

describe('runMigrations', () => {
  function fakePool() {
    const applied = new Set();
    const executed = [];
    return {
      executed,
      query: jest.fn(async (sql, params) => {
        if (/^SELECT name FROM schema_migrations/.test(sql)) return [[...applied].map((name) => ({ name }))];
        if (/^INSERT INTO schema_migrations/.test(sql)) { applied.add(params[0]); return [{}]; }
        executed.push(sql);
        if (/BOOM/.test(sql)) { const e = new Error('syntax error'); throw e; }
        return [[]];
      }),
    };
  }
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpos-mig-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('applies pending files in order, once, and records them', async () => {
    fs.writeFileSync(path.join(dir, '002_b.sql'), 'CREATE TABLE b (id INT);');
    fs.writeFileSync(path.join(dir, '001_a.sql'), 'CREATE TABLE a (id INT); CREATE TABLE a2 (id INT);');
    const pool = fakePool();
    const r1 = await runMigrations(pool, { dir, log() {} });
    expect(r1.applied).toEqual(['001_a.sql', '002_b.sql']);
    expect(pool.executed.filter((s) => s.startsWith('CREATE TABLE ') && !s.includes('schema_migrations')).map((s) => s.split(' ')[2])).toEqual(['a', 'a2', 'b']);
    const r2 = await runMigrations(pool, { dir, log() {} });
    expect(r2).toEqual({ applied: [], skipped: ['001_a.sql', '002_b.sql'] });
    expect((await status(pool, { dir })).every((m) => m.applied)).toBe(true);
  });

  it('stops at a failing file, names it, and does not record it', async () => {
    fs.writeFileSync(path.join(dir, '001_ok.sql'), 'CREATE TABLE ok (id INT);');
    fs.writeFileSync(path.join(dir, '002_bad.sql'), 'CREATE TABLE BOOM (id INT);');
    fs.writeFileSync(path.join(dir, '003_never.sql'), 'CREATE TABLE never (id INT);');
    const pool = fakePool();
    await expect(runMigrations(pool, { dir, log() {} })).rejects.toThrow(/002_bad\.sql: syntax error[\s\S]*BOOM/);
    expect((await status(pool, { dir })).map((m) => m.applied)).toEqual([true, false, false]);
  });
});

describe('explainAccessError', () => {
  it('gives actionable grants for the denied-database case', () => {
    const msg = explainAccessError({ code: 'ER_DBACCESS_DENIED_ERROR' });
    expect(msg).toMatch(/CREATE DATABASE/);
    expect(msg).toMatch(/GRANT ALL PRIVILEGES/);
    expect(msg).not.toMatch(/password/i);
  });
  it('returns null for unknown errors', () => {
    expect(explainAccessError({ code: 'EWHAT' })).toBeNull();
  });
});
