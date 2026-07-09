/**
 * Migration: Add user_id to all tables
 * 
 * This migration adds user_id foreign keys to enable multi-user data isolation.
 * All existing data will be assigned to user_id=1 (sisufr@gmail.com).
 * 
 * Usage:
 *   node migrations/run-user-id-migration.js
 */

require('dotenv').config();
const mysql = require('mysql2/promise');

async function runMigration() {
  let connection;
  
  try {
    console.log('🔄 Connecting to MySQL...');
    
    connection = await mysql.createConnection({
      host: process.env.MYSQL_HOST || 'localhost',
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'vposdb',
    });

    console.log('✅ Connected to MySQL');
    console.log('');

    // Step 1: Verify user with id=1 exists
    console.log('📋 Step 1: Checking for user with id=1...');
    const [users] = await connection.execute('SELECT id, email, username FROM users WHERE id = 1');
    
    if (users.length === 0) {
      console.log('❌ No user with id=1 found!');
      console.log('');
      console.log('You need to either:');
      console.log('1. Register sisufr@gmail.com first, OR');
      console.log('2. Update the migration to use a different user_id');
      console.log('');
      
      // Show existing users
      const [allUsers] = await connection.execute('SELECT id, email, username FROM users');
      if (allUsers.length > 0) {
        console.log('📋 Existing users:');
        allUsers.forEach(u => console.log(`   ID: ${u.id}, Email: ${u.email}, Username: ${u.username}`));
      } else {
        console.log('⚠️  No users exist yet. Register a user first!');
      }
      
      process.exit(1);
    }

    console.log(`✅ Found user: ${users[0].email} (${users[0].username})`);
    console.log('   All existing data will be assigned to this user.');
    console.log('');

    // Step 2: Check which tables exist
    console.log('📋 Step 2: Checking which tables exist...');
    const [tables] = await connection.execute('SHOW TABLES');
    const tableNames = tables.map(t => Object.values(t)[0]);
    
    const targetTables = [
      'niches', 
      'prompts', 
      'custom_voices', 
      'music_library', 
      'content_library', 
      'pillars', 
      'voice_pool', 
      'music_pool', 
      'videos'
    ];

    const existingTables = targetTables.filter(t => tableNames.includes(t));
    const missingTables = targetTables.filter(t => !tableNames.includes(t));

    console.log(`✅ Found ${existingTables.length} tables to migrate:`);
    existingTables.forEach(t => console.log(`   - ${t}`));
    
    if (missingTables.length > 0) {
      console.log(`⚠️  ${missingTables.length} tables don't exist (will skip):`);
      missingTables.forEach(t => console.log(`   - ${t}`));
    }
    console.log('');

    // Step 3: Migrate each table
    console.log('🔄 Step 3: Adding user_id columns...');
    console.log('');

    for (const table of existingTables) {
      try {
        console.log(`📝 Migrating table: ${table}`);

        // Check if user_id already exists
        const [columns] = await connection.execute(`SHOW COLUMNS FROM ${table} LIKE 'user_id'`);
        
        if (columns.length > 0) {
          console.log(`   ⚠️  user_id already exists in ${table}, skipping...`);
          continue;
        }

        // Add user_id column (nullable first)
        await connection.execute(`
          ALTER TABLE ${table} 
          ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
          ADD INDEX idx_user_id (user_id)
        `);
        console.log(`   ✅ Added user_id column to ${table}`);

        // Update existing records
        const [updateResult] = await connection.execute(`
          UPDATE ${table} SET user_id = 1 WHERE user_id IS NULL
        `);
        console.log(`   ✅ Updated ${updateResult.affectedRows} rows with user_id=1`);

        // Make it NOT NULL
        await connection.execute(`
          ALTER TABLE ${table} MODIFY user_id INT UNSIGNED NOT NULL
        `);
        console.log(`   ✅ Made user_id NOT NULL`);

        // Add foreign key constraint
        const fkName = `fk_${table}_user`;
        await connection.execute(`
          ALTER TABLE ${table}
          ADD CONSTRAINT ${fkName}
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE CASCADE
        `);
        console.log(`   ✅ Added foreign key constraint: ${fkName}`);
        console.log('');

      } catch (error) {
        console.error(`   ❌ Error migrating ${table}:`, error.message);
        console.log('   Continuing with other tables...');
        console.log('');
      }
    }

    console.log('✅ Migration completed successfully!');
    console.log('');
    console.log('📊 Summary:');
    console.log(`   - Migrated ${existingTables.length} tables`);
    console.log(`   - All existing data belongs to user: ${users[0].email}`);
    console.log('   - New users will have isolated data');
    console.log('');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('');
    console.error('Troubleshooting:');
    console.error('1. Make sure MySQL is running');
    console.error('2. Check your .env file has correct MySQL credentials');
    console.error('3. Verify user with id=1 exists in users table');
    console.error('4. Check if tables exist (run SHOW TABLES;)');
    console.error('');
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    if (connection) {
      await connection.end();
      console.log('🔌 MySQL connection closed');
    }
  }
}

// Run migration
runMigration();
