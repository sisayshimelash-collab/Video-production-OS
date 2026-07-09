/**
 * Migration: Create users table for authentication
 * 
 * Run: node migrations/create-users-table.js
 */

const mysql = require('mysql2/promise');
require('dotenv').config();

async function createUsersTable() {
  let connection;

  try {
    console.log('🔄 Connecting to MySQL...');
    
    connection = await mysql.createConnection({
      host: process.env.MYSQL_HOST || 'localhost',
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'visay_db',
    });

    console.log('✅ Connected to MySQL');

    // Create users table
    console.log('🔄 Creating users table...');
    
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        username VARCHAR(100) UNIQUE NOT NULL,
        full_name VARCHAR(255),
        tier ENUM('free', 'premium') DEFAULT 'free',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        last_login_at TIMESTAMP NULL,
        is_active BOOLEAN DEFAULT TRUE,
        email_verified BOOLEAN DEFAULT FALSE,
        INDEX idx_email (email),
        INDEX idx_username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    console.log('✅ Users table created successfully');

    // Create user_sessions table for refresh tokens
    console.log('🔄 Creating user_sessions table...');
    
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        refresh_token VARCHAR(500) NOT NULL,
        ip_address VARCHAR(45),
        user_agent TEXT,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_user_id (user_id),
        INDEX idx_refresh_token (refresh_token)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    console.log('✅ User sessions table created successfully');

    // Check if jobs table exists and add user_id column
    console.log('🔄 Adding user_id to jobs table (if it exists)...');
    
    try {
      const [tables] = await connection.execute(`
        SELECT COUNT(*) as count FROM information_schema.tables 
        WHERE table_schema = ? AND table_name = 'jobs'
      `, [process.env.MYSQL_DATABASE || 'visay_db']);

      if (tables[0].count > 0) {
        // Check if user_id column already exists
        const [columns] = await connection.execute(`
          SELECT COUNT(*) as count FROM information_schema.columns 
          WHERE table_schema = ? AND table_name = 'jobs' AND column_name = 'user_id'
        `, [process.env.MYSQL_DATABASE || 'visay_db']);

        if (columns[0].count === 0) {
          await connection.execute(`
            ALTER TABLE jobs 
            ADD COLUMN user_id INT NULL,
            ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
            ADD INDEX idx_jobs_user_id (user_id)
          `);
          console.log('✅ Added user_id to jobs table');
        } else {
          console.log('ℹ️  user_id column already exists in jobs table');
        }
      } else {
        console.log('ℹ️  jobs table does not exist yet (will be created when jobs are used)');
      }
    } catch (err) {
      console.log('ℹ️  Could not modify jobs table (might not exist yet):', err.message);
    }

    console.log('');
    console.log('═══════════════════════════════════════');
    console.log('✅ MIGRATION COMPLETE');
    console.log('═══════════════════════════════════════');
    console.log('');
    console.log('Tables created:');
    console.log('  • users');
    console.log('  • user_sessions');
    console.log('');
    console.log('Next steps:');
    console.log('  1. Add JWT_SECRET to .env file');
    console.log('  2. Run: node server.js');
    console.log('  3. Test registration: POST /api/auth/register');
    console.log('');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('');
    console.error('Common issues:');
    console.error('  • Check MySQL is running');
    console.error('  • Verify credentials in .env');
    console.error('  • Ensure database exists');
    console.error('');
    process.exit(1);
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

// Run migration
createUsersTable();
