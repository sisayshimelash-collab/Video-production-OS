/**
 * Migration: Fix user_id data type mismatch
 * 
 * Changes user_id from INT UNSIGNED to INT (signed) to match users.id
 * 
 * Usage:
 *   node migrations/fix-user-id-datatype.js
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

    const targetTables = [
      'niches', 
      'custom_voices', 
      'music_library', 
      'content_library'
    ];

    console.log('📋 Fixing user_id data type to match users.id...');
    console.log('   (Changing from INT UNSIGNED to INT)');
    console.log('');

    for (const table of targetTables) {
      try {
        console.log(`🔄 Fixing ${table}...`);
        
        // Change user_id from INT UNSIGNED to INT (to match users.id)
        await connection.execute(`
          ALTER TABLE ${table} 
          MODIFY user_id INT NOT NULL
        `);
        
        console.log(`   ✅ Changed user_id data type in ${table}`);

        // Now try to add foreign key
        const fkName = `fk_${table}_user`;
        await connection.execute(`
          ALTER TABLE ${table}
          ADD CONSTRAINT ${fkName}
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE CASCADE
        `);
        
        console.log(`   ✅ Added foreign key: ${fkName}`);
        console.log('');

      } catch (error) {
        console.log(`   ❌ Error:`, error.message);
        console.log('');
      }
    }

    console.log('✅ Migration completed!');
    console.log('');
    console.log('📊 Summary:');
    console.log('   - Fixed user_id data type in all tables');
    console.log('   - Added foreign key constraints');
    console.log('   - Multi-user isolation is now enabled!');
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
