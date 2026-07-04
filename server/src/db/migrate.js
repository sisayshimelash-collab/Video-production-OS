"use strict";

require('dotenv').config();
const fs = require('fs').promises;
const path = require('path');
const { pool, testConnection, executeSQL } = require('./connection');

async function runMigrations() {
  console.log('🚀 Starting database migrations...\n');

  try {
    // Test connection first
    await testConnection();
    console.log('');

    // Get all migration files
    const migrationsDir = path.join(__dirname, 'migrations');
    const files = await fs.readdir(migrationsDir);
    const sqlFiles = files.filter(f => f.endsWith('.sql')).sort();

    console.log(`📁 Found ${sqlFiles.length} migration files\n`);

    // Execute each migration
    for (const file of sqlFiles) {
      console.log(`⏳ Running migration: ${file}`);
      const sqlPath = path.join(migrationsDir, file);
      const sql = await fs.readFile(sqlPath, 'utf8');
      
      // Split by semicolon and execute each statement
      const statements = sql.split(';').filter(s => s.trim().length > 0);
      
      for (const statement of statements) {
        await pool.query(statement);
      }
      
      console.log(`✅ Completed: ${file}\n`);
    }

    console.log('🎉 All migrations completed successfully!\n');
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run migrations
runMigrations();
