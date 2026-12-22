"use strict";

/**
 * Database migration runner.
 *
 *   npm run db:setup     apply all pending migrations (safe to re-run)
 *   npm run db:status    show applied / pending migrations
 *
 * Migrations are the *.sql files in ./migrations, applied in filename order.
 * Each file runs once; applied files are recorded in `schema_migrations`.
 * MySQL DDL is not transactional, so if a file fails part-way the run stops
 * and names the file and statement; fix it and re-run.
 */

const fs = require("fs");
const path = require("path");

const MIGRATIONS_DIR = path.join(__dirname, "migrations");

/** Splits SQL into statements on `;` outside quotes, backticks and comments. */
function splitStatements(sql) {
  const out = [];
  let cur = "";
  let quote = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    const n = sql[i + 1];
    if (quote) {
      cur += c;
      if (c === "\\" && quote !== "`") { cur += n || ""; i++; continue; }
      if (c === quote) {
        if (n === quote) { cur += n; i++; continue; } // doubled quote
        quote = null;
      }
      continue;
    }
    if (c === "-" && n === "-" && (sql[i + 2] === " " || sql[i + 2] === "\n" || sql[i + 2] === undefined)) {
      while (i < sql.length && sql[i] !== "\n") i++;
      cur += "\n";
      continue;
    }
    if (c === "#") { while (i < sql.length && sql[i] !== "\n") i++; cur += "\n"; continue; }
    if (c === "/" && n === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? sql.length : end + 1;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { quote = c; cur += c; continue; }
    if (c === ";") {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function listMigrationFiles(dir = MIGRATIONS_DIR) {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
}

async function ensureTrackingTable(pool) {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name VARCHAR(255) PRIMARY KEY,
       applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );
}

async function appliedSet(pool) {
  const [rows] = await pool.query("SELECT name FROM schema_migrations");
  return new Set(rows.map((r) => r.name));
}

/** @returns {Promise<{applied:string[], skipped:string[]}>} */
async function runMigrations(pool, { dir = MIGRATIONS_DIR, log = console.log } = {}) {
  await ensureTrackingTable(pool);
  const done = await appliedSet(pool);
  const applied = [];
  const skipped = [];
  for (const file of listMigrationFiles(dir)) {
    if (done.has(file)) { skipped.push(file); continue; }
    log(`Running ${file}`);
    const statements = splitStatements(fs.readFileSync(path.join(dir, file), "utf8"));
    for (const stmt of statements) {
      try {
        await pool.query(stmt);
      } catch (err) {
        err.message = `${file}: ${err.message}\n  statement: ${stmt.slice(0, 200).replace(/\s+/g, " ")}`;
        throw err;
      }
    }
    await pool.query("INSERT INTO schema_migrations (name) VALUES (?)", [file]);
    applied.push(file);
  }
  return { applied, skipped };
}

async function status(pool, { dir = MIGRATIONS_DIR } = {}) {
  await ensureTrackingTable(pool);
  const done = await appliedSet(pool);
  return listMigrationFiles(dir).map((f) => ({ name: f, applied: done.has(f) }));
}

function explainAccessError(err) {
  const db = process.env.MYSQL_DATABASE || "vposdb";
  const user = process.env.MYSQL_USER || "vpos_admin";
  if (err.code === "ER_DBACCESS_DENIED_ERROR" || err.code === "ER_BAD_DB_ERROR") {
    return (
      `The MySQL user "${user}" cannot use database "${db}" (${err.code}).\n` +
      `Ask a MySQL admin (e.g. root) to run:\n` +
      `  CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n` +
      `  GRANT ALL PRIVILEGES ON \`${db}\`.* TO '${user}'@'localhost';\n` +
      `  FLUSH PRIVILEGES;\n` +
      `then re-run this command.`
    );
  }
  if (err.code === "ER_ACCESS_DENIED_ERROR") return `MySQL rejected the username/password in .env (MYSQL_USER / MYSQL_PASSWORD).`;
  if (err.code === "ECONNREFUSED") return `Could not reach MySQL at ${process.env.MYSQL_HOST || "localhost"} - is it running?`;
  return null;
}

async function main() {
  require("dotenv").config();
  const { pool, testConnection } = require("./connection");
  try {
    await testConnection();
    if (process.argv.includes("--status")) {
      for (const m of await status(pool)) console.log(`${m.applied ? "applied" : "PENDING"}  ${m.name}`);
    } else {
      const { applied, skipped } = await runMigrations(pool);
      console.log(`\nDone. Applied ${applied.length}, already applied ${skipped.length}.`);
    }
    await pool.end();
  } catch (err) {
    console.error(`\nMigration failed: ${explainAccessError(err) || err.message}`);
    await pool.end().catch(() => {});
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { splitStatements, runMigrations, status, listMigrationFiles, explainAccessError };
