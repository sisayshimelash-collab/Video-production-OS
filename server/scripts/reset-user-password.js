#!/usr/bin/env node
'use strict';

/**
 * Reset User Password Script
 *
 * Uses the project's exact password hashing mechanism (bcrypt with 12 rounds)
 * to reset a user's password in the local MySQL database.
 *
 * Usage: node scripts/reset-user-password.js <email> <new-password>
 * Example: node scripts/reset-user-password.js sisufr@gmail.com NewSecurePass123
 */

require('dotenv').config();
const bcrypt = require('bcrypt');
const { pool } = require('../src/db/connection');

// Must match password.service.js SALT_ROUNDS
const SALT_ROUNDS = 12;

async function resetPassword(email, newPassword) {
  let connection;

  try {
    // Validate password strength (matching password.service.js)
    if (!newPassword || newPassword.length < 8) {
      throw new Error('Password must be at least 8 characters long');
    }
    if (newPassword.length > 100) {
      throw new Error('Password must be less than 100 characters');
    }
    if (!/[a-z]/.test(newPassword)) {
      throw new Error('Password must contain at least one lowercase letter');
    }
    if (!/[A-Z]/.test(newPassword)) {
      throw new Error('Password must contain at least one uppercase letter');
    }
    if (!/[0-9]/.test(newPassword)) {
      throw new Error('Password must contain at least one number');
    }

    // Hash the new password using project's mechanism (bcrypt, 12 rounds)
    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);

    // Get connection from pool
    connection = await pool.getConnection();

    // Update the user's password in the database
    const [result] = await connection.execute(
      'UPDATE users SET password_hash = ? WHERE email = ?',
      [hashedPassword, email.toLowerCase()]
    );

    if (result.affectedRows === 0) {
      console.error(`❌ Error: No user found with email: ${email}`);
      process.exit(1);
    }

    // Verify the hash works by testing it
    const isValid = await bcrypt.compare(newPassword, hashedPassword);
    if (!isValid) {
      throw new Error('Hash verification failed - something went wrong');
    }

    console.log(`✅ Password successfully reset for: ${email}`);
    console.log(`   New password: ${newPassword}`);
    console.log(`   Hashed (bcrypt, ${SALT_ROUNDS} rounds): ${hashedPassword.substring(0, 30)}...`);
    console.log(`   Hash verified: ${isValid}`);

    process.exit(0);
  } catch (err) {
    console.error('❌ Error resetting password:', err.message);
    process.exit(1);
  } finally {
    if (connection) {
      connection.release();
    }
    // Close the pool to exit cleanly
    await pool.end();
  }
}

// Get command line arguments
const email = process.argv[2];
const newPassword = process.argv[3];

if (!email || !newPassword) {
  console.error('Usage: node scripts/reset-user-password.js <email> <new-password>');
  console.error('Example: node scripts/reset-user-password.js sisufr@gmail.com MyNewPassword123');
  console.error('');
  console.error('Password requirements:');
  console.error('  - At least 8 characters');
  console.error('  - At least one uppercase letter');
  console.error('  - At least one lowercase letter');
  console.error('  - At least one number');
  process.exit(1);
}

// Run the reset
resetPassword(email, newPassword);