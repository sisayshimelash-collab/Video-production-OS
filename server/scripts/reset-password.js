#!/usr/bin/env node
'use strict';

/**
 * Password Reset Script
 * 
 * Usage: node reset-password.js <email> <new-password>
 */

require('dotenv').config();
const bcrypt = require('bcrypt');
const { pool } = require('../src/db/connection');

async function resetPassword(email, newPassword) {
  try {
    // Hash the new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    
    // Update the user's password in the database
    const [result] = await pool.query(
      'UPDATE users SET password_hash = ? WHERE email = ?',
      [hashedPassword, email]
    );
    
    if (result.affectedRows === 0) {
      console.error(`❌ Error: No user found with email: ${email}`);
      process.exit(1);
    }
    
    console.log(`✅ Password successfully reset for: ${email}`);
    console.log(`   New password: ${newPassword}`);
    console.log(`   Hashed: ${hashedPassword.substring(0, 20)}...`);
    
    process.exit(0);
  } catch (err) {
    console.error('❌ Error resetting password:', err.message);
    process.exit(1);
  }
}

// Get command line arguments
const email = process.argv[2];
const newPassword = process.argv[3];

if (!email || !newPassword) {
  console.error('Usage: node reset-password.js <email> <new-password>');
  console.error('Example: node reset-password.js user@example.com MyNewPassword123');
  process.exit(1);
}

// Run the reset
resetPassword(email, newPassword);
