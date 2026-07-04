"use strict";

const mysql = require('mysql2/promise');

// Connection pool configuration (MAMP style - no port needed)
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  user: process.env.MYSQL_USER || 'vpos_admin',
  password: process.env.MYSQL_PASSWORD || 'vpos1234',
  database: process.env.MYSQL_DATABASE || 'vposdb',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  charset: 'utf8mb4'
});

// Test connection on startup
async function testConnection() {
  try {
    const connection = await pool.getConnection();
    console.log('✅ MySQL database connected successfully');
    console.log(`   Database: ${process.env.MYSQL_DATABASE || 'vposdb'}`);
    console.log(`   Host: ${process.env.MYSQL_HOST || 'localhost'}`);
    connection.release();
    return true;
  } catch (error) {
    console.error('❌ MySQL connection failed:', error.message);
    console.error('   Please check your .env MySQL credentials');
    throw error;
  }
}

// Execute raw SQL query (for migrations)
async function executeSQL(sql) {
  const connection = await pool.getConnection();
  try {
    await connection.query(sql);
    connection.release();
  } catch (error) {
    connection.release();
    throw error;
  }
}

module.exports = { pool, testConnection, executeSQL };
