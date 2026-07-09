#!/usr/bin/env node
'use strict';

/**
 * Migration: Create videos table
 * Run: node migrations/create-videos-table.js
 */

const mysql = require('mysql2/promise');
require('dotenv').config();

async function createVideosTable() {
  let connection;
  
  try {
    console.log('🔄 Connecting to MySQL...');
    
    connection = await mysql.createConnection({
      host: process.env.MYSQL_HOST || 'localhost',
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'vposdb',
      multipleStatements: true
    });
    
    console.log('✅ Connected to MySQL');
    console.log('📋 Creating videos table...');
    
    // Create videos table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS videos (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_id VARCHAR(255) NOT NULL UNIQUE COMMENT 'Job ID from job manager',
        user_id INT NOT NULL COMMENT 'Owner of this video',
        title VARCHAR(500) NOT NULL COMMENT 'Video title',
        script TEXT COMMENT 'Video script/content',
        video_mode VARCHAR(50) DEFAULT 'documentary' COMMENT 'Video generation mode',
        voice_model VARCHAR(255) COMMENT 'Voice model used',
        file_size BIGINT UNSIGNED DEFAULT 0 COMMENT 'Video file size in bytes',
        duration_seconds DECIMAL(10,2) DEFAULT 0 COMMENT 'Video duration in seconds',
        niche_id INT NULL COMMENT 'Associated niche (if any)',
        niche_name VARCHAR(200) NULL COMMENT 'Niche name for quick access',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_user_id (user_id),
        INDEX idx_job_id (job_id),
        INDEX idx_niche_id (niche_id),
        INDEX idx_created_at (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    
    console.log('✅ Videos table created successfully');
    
    // Add foreign key to niches if niches table exists
    try {
      await connection.query(`
        ALTER TABLE videos 
        ADD CONSTRAINT fk_videos_niche 
        FOREIGN KEY (niche_id) REFERENCES niches(id) ON DELETE SET NULL
      `);
      console.log('✅ Added foreign key constraint to niches');
    } catch (err) {
      if (err.code === 'ER_DUP_KEYNAME') {
        console.log('ℹ️  Foreign key to niches already exists');
      } else {
        console.log('⚠️  Could not add niche foreign key (table might not exist yet)');
      }
    }
    
    // Check table structure
    const [columns] = await connection.query('DESCRIBE videos');
    console.log('\n📊 Videos table structure:');
    console.table(columns.map(col => ({
      Field: col.Field,
      Type: col.Type,
      Null: col.Null,
      Key: col.Key,
      Default: col.Default
    })));
    
    console.log('\n✅ Migration completed successfully!');
    console.log('\n📝 Summary:');
    console.log('- Created videos table with user_id for multi-user support');
    console.log('- Added indexes for performance');
    console.log('- Added foreign key to users table (CASCADE delete)');
    console.log('- Ready to store video metadata!');
    
  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    console.error('\nTroubleshooting:');
    console.error('1. Make sure MySQL is running');
    console.error('2. Check your .env file has correct MySQL credentials');
    console.error('3. Verify users table exists (run create-users-table.js first)');
    console.error('4. Check if you have permission to create tables');
    throw error;
  } finally {
    if (connection) {
      await connection.end();
      console.log('\n🔌 MySQL connection closed');
    }
  }
}

// Run migration
if (require.main === module) {
  createVideosTable()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { createVideosTable };
