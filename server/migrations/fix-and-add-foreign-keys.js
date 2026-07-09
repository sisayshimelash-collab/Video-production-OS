/**
 * Migration: Fix and add foreign key constraints
 * 
 * This checks the users table structure and adds foreign keys
 * 
 * Usage:
 *   node migrations/fix-and-add-foreign-keys.js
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

    // Step 1: Check users table structure
    console.log('📋 Step 1: Checking users table structure...');
    const [tableInfo] = await connection.execute('SHOW CREATE TABLE users');
    const createStatement = tableInfo[0]['Create Table'];
    
    console.log('Users table structure:');
    console.log(createStatement);
    console.log('');

    // Check if id is primary key and auto increment
    if (!createStatement.includes('PRIMARY KEY') || !createStatement.includes('AUTO_INCREMENT')) {
      console.log('⚠️  Users table id column needs to be PRIMARY KEY and AUTO_INCREMENT');
      console.log('');
    }

    // Check table engine
    if (createStatement.includes('ENGINE=MyISAM')) {
      console.log('⚠️  Users table is using MyISAM engine. Converting to InnoDB...');
      await connection.execute('ALTER TABLE users ENGINE=InnoDB');
      console.log('✅ Converted users table to InnoDB');
      console.log('');
    }

    // Step 2: Check which tables have user_id but no foreign key
    console.log('📋 Step 2: Checking tables with user_id...');
    
    const targetTables = [
      'niches', 
      'custom_voices', 
      'music_library', 
      'content_library'
    ];

    const tablesToFix = [];

    for (const table of targetTables) {
      try {
        // Check if table exists
        const [tables] = await connection.execute(`SHOW TABLES LIKE '${table}'`);
        if (tables.length === 0) continue;

        // Check if user_id column exists
        const [columns] = await connection.execute(`SHOW COLUMNS FROM ${table} LIKE 'user_id'`);
        if (columns.length === 0) continue;

        // Check if foreign key exists
        const [keys] = await connection.execute(`
          SELECT CONSTRAINT_NAME 
          FROM information_schema.TABLE_CONSTRAINTS 
          WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'
        `, [process.env.MYSQL_DATABASE || 'vposdb', table]);

        const hasForeignKey = keys.some(k => k.CONSTRAINT_NAME.includes('user'));

        if (!hasForeignKey) {
          tablesToFix.push(table);
          console.log(`   ⚠️  ${table} has user_id but no foreign key`);
        } else {
          console.log(`   ✅ ${table} already has foreign key`);
        }

      } catch (error) {
        console.log(`   ❌ Error checking ${table}:`, error.message);
      }
    }

    console.log('');

    if (tablesToFix.length === 0) {
      console.log('✅ All tables already have foreign keys!');
      return;
    }

    // Step 3: Convert tables to InnoDB if needed
    console.log('📋 Step 3: Ensuring tables use InnoDB engine...');
    for (const table of tablesToFix) {
      try {
        const [tableInfo] = await connection.execute(`SHOW CREATE TABLE ${table}`);
        const createStatement = tableInfo[0]['Create Table'];
        
        if (createStatement.includes('ENGINE=MyISAM')) {
          console.log(`   🔄 Converting ${table} to InnoDB...`);
          await connection.execute(`ALTER TABLE ${table} ENGINE=InnoDB`);
          console.log(`   ✅ Converted ${table} to InnoDB`);
        } else {
          console.log(`   ✅ ${table} already uses InnoDB`);
        }
      } catch (error) {
        console.log(`   ❌ Error converting ${table}:`, error.message);
      }
    }
    console.log('');

    // Step 4: Add foreign keys
    console.log('📋 Step 4: Adding foreign key constraints...');
    for (const table of tablesToFix) {
      try {
        const fkName = `fk_${table}_user`;
        console.log(`   🔄 Adding foreign key to ${table}...`);
        
        await connection.execute(`
          ALTER TABLE ${table}
          ADD CONSTRAINT ${fkName}
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE CASCADE
        `);
        
        console.log(`   ✅ Added foreign key: ${fkName}`);
      } catch (error) {
        console.log(`   ❌ Error adding foreign key to ${table}:`, error.message);
        
        // Show more detailed error info
        if (error.message.includes('foreign key constraint')) {
          console.log(`   💡 Tip: Check if all user_id values in ${table} exist in users table`);
          
          // Check for orphaned records
          const [orphans] = await connection.execute(`
            SELECT COUNT(*) as count 
            FROM ${table} t 
            LEFT JOIN users u ON t.user_id = u.id 
            WHERE u.id IS NULL
          `);
          
          if (orphans[0].count > 0) {
            console.log(`   ⚠️  Found ${orphans[0].count} records with invalid user_id`);
          }
        }
      }
    }

    console.log('');
    console.log('✅ Migration completed!');
    console.log('');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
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
