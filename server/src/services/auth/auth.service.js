/**
 * Authentication Service
 * 
 * Handles user registration, login, and JWT token management
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');
const { hashPassword, verifyPassword } = require('./password.service');
const config = require('../../config');

// JWT configuration from config
const JWT_SECRET = config.jwt.secret;
const JWT_EXPIRES_IN = config.jwt.expiresIn;
const JWT_REFRESH_EXPIRES_IN = config.jwt.refreshExpiresIn;

/** Refresh tokens are stored as a SHA-256 digest, so a database leak does not hand out working sessions. */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/** When a refresh token stops being valid: the token's own `exp`, so the database row and the JWT always agree. */
function refreshExpiry(token) {
  const decoded = jwt.decode(token);
  if (decoded && Number.isFinite(decoded.exp)) return new Date(decoded.exp * 1000);
  return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
}

/**
 * Get database connection
 */
async function getConnection() {
  return await mysql.createConnection({
    host: config.mysql.host,
    user: config.mysql.user,
    password: config.mysql.password,
    database: config.mysql.database,
  });
}

/**
 * Register a new user
 * 
 * @param {object} userData - User registration data
 * @returns {Promise<{user, accessToken, refreshToken}>}
 */
async function register(userData) {
  const { email, password, username, fullName } = userData;

  // Validate required fields
  if (!email || !password || !username) {
    throw new Error('Email, password, and username are required');
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    throw new Error('Invalid email format');
  }

  // Validate username format (alphanumeric, underscore, hyphen)
  const usernameRegex = /^[a-zA-Z0-9_-]{3,30}$/;
  if (!usernameRegex.test(username)) {
    throw new Error('Username must be 3-30 characters (letters, numbers, _, -)');
  }

  const connection = await getConnection();

  try {
    // Check if email already exists
    const [existingEmail] = await connection.execute(
      'SELECT id FROM users WHERE email = ?',
      [email.toLowerCase()]
    );

    if (existingEmail.length > 0) {
      throw new Error('Email already registered');
    }

    // Check if username already exists
    const [existingUsername] = await connection.execute(
      'SELECT id FROM users WHERE username = ?',
      [username.toLowerCase()]
    );

    if (existingUsername.length > 0) {
      throw new Error('Username already taken');
    }

    // Hash password
    const passwordHash = await hashPassword(password);

    // Create user
    const [result] = await connection.execute(
      `INSERT INTO users (email, password_hash, username, full_name, tier, email_verified)
       VALUES (?, ?, ?, ?, 'free', FALSE)`,
      [email.toLowerCase(), passwordHash, username.toLowerCase(), fullName || null]
    );

    const userId = result.insertId;

    // Get created user
    const [users] = await connection.execute(
      'SELECT id, email, username, full_name, tier, created_at FROM users WHERE id = ?',
      [userId]
    );

    const user = users[0];

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Store refresh token in database
    await storeRefreshToken(connection, userId, refreshToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.full_name,
        tier: user.tier,
        createdAt: user.created_at,
      },
      accessToken,
      refreshToken,
    };

  } finally {
    await connection.end();
  }
}

/**
 * Login a user
 * 
 * @param {string} emailOrUsername - Email or username
 * @param {string} password - Password
 * @returns {Promise<{user, accessToken, refreshToken}>}
 */
async function login(emailOrUsername, password) {
  if (!emailOrUsername || !password) {
    throw new Error('Email/username and password are required');
  }

  const connection = await getConnection();

  try {
    // Find user by email or username
    const [users] = await connection.execute(
      `SELECT id, email, password_hash, username, full_name, tier, is_active, email_verified
       FROM users 
       WHERE email = ? OR username = ?`,
      [emailOrUsername.toLowerCase(), emailOrUsername.toLowerCase()]
    );

    if (users.length === 0) {
      throw new Error('Invalid credentials');
    }

    const user = users[0];

    // Check if account is active
    if (!user.is_active) {
      throw new Error('Account is disabled');
    }

    // Verify password
    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
      throw new Error('Invalid credentials');
    }

    // Update last login
    await connection.execute(
      'UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?',
      [user.id]
    );

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Store refresh token
    await storeRefreshToken(connection, user.id, refreshToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.full_name,
        tier: user.tier,
        emailVerified: user.email_verified,
      },
      accessToken,
      refreshToken,
    };

  } finally {
    await connection.end();
  }
}

/**
 * Refresh access token
 * 
 * @param {string} refreshToken - Refresh token
 * @returns {Promise<{accessToken, refreshToken}>}
 */
async function refreshAccessToken(refreshToken) {
  if (!refreshToken) {
    throw new Error('Refresh token is required');
  }

  const connection = await getConnection();

  try {
    // Verify refresh token
    const decoded = jwt.verify(refreshToken, JWT_SECRET);
    if (decoded.type !== 'refresh') throw new Error('Invalid or expired refresh token');

    // Check if token exists in database and is not expired
    const [sessions] = await connection.execute(
      `SELECT user_id FROM user_sessions 
       WHERE refresh_token = ? AND user_id = ? AND expires_at > CURRENT_TIMESTAMP`,
      [hashToken(refreshToken), decoded.userId]
    );

    if (sessions.length === 0) {
      throw new Error('Invalid or expired refresh token');
    }

    const userId = sessions[0].user_id;

    // Get user
    const [users] = await connection.execute(
      'SELECT id, email, username, full_name, tier FROM users WHERE id = ? AND is_active = TRUE',
      [userId]
    );

    if (users.length === 0) {
      throw new Error('User not found or disabled');
    }

    const user = users[0];

    // Generate new tokens
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);

    // Delete old refresh token
    await connection.execute(
      'DELETE FROM user_sessions WHERE refresh_token = ?',
      [hashToken(refreshToken)]
    );

    // Store new refresh token
    await storeRefreshToken(connection, userId, newRefreshToken);

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };

  } finally {
    await connection.end();
  }
}

/**
 * Logout user (invalidate refresh token)
 * 
 * @param {string} refreshToken - Refresh token to invalidate
 */
async function logout(refreshToken) {
  if (!refreshToken) {
    return; // Nothing to do
  }

  const connection = await getConnection();

  try {
    await connection.execute(
      'DELETE FROM user_sessions WHERE refresh_token = ?',
      [hashToken(refreshToken)]
    );
  } finally {
    await connection.end();
  }
}

/**
 * Get user by ID
 * 
 * @param {number} userId - User ID
 * @returns {Promise<object|null>}
 */
async function getUserById(userId) {
  const connection = await getConnection();

  try {
    const [users] = await connection.execute(
      'SELECT id, email, username, full_name, tier, created_at, email_verified FROM users WHERE id = ? AND is_active = TRUE',
      [userId]
    );

    if (users.length === 0) {
      return null;
    }

    const user = users[0];
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      fullName: user.full_name,
      tier: user.tier,
      createdAt: user.created_at,
      emailVerified: user.email_verified,
    };

  } finally {
    await connection.end();
  }
}

/**
 * Generate access token (short-lived)
 * 
 * @param {object} user - User data
 * @returns {string} - JWT access token
 */
function generateAccessToken(user) {
  const payload = {
    userId: user.id,
    email: user.email,
    username: user.username,
    tier: user.tier,
    type: 'access',
  };

  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

/**
 * Generate refresh token (long-lived)
 * 
 * @param {object} user - User data
 * @returns {string} - JWT refresh token
 */
function generateRefreshToken(user) {
  const payload = {
    userId: user.id,
    type: 'refresh',
    jti: crypto.randomUUID(), // unique per token: two tokens minted in the same second must not be identical
  };

  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_REFRESH_EXPIRES_IN });
}

/**
 * Store refresh token in database
 * 
 * @param {object} connection - MySQL connection
 * @param {number} userId - User ID
 * @param {string} refreshToken - Refresh token
 */
async function storeRefreshToken(connection, userId, refreshToken, ipAddress = null, userAgent = null) {
  // The session expires exactly when the token does (JWT_REFRESH_EXPIRES_IN); only a digest is stored.
  await connection.execute(
    `INSERT INTO user_sessions (user_id, refresh_token, ip_address, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, hashToken(refreshToken), ipAddress, userAgent, refreshExpiry(refreshToken)]
  );
}

/**
 * Verify JWT token
 * 
 * @param {string} token - JWT token
 * @returns {object} - Decoded token payload
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    throw new Error('Invalid or expired token');
  }
}

module.exports = {
  register,
  login,
  refreshAccessToken,
  logout,
  getUserById,
  verifyToken,
  hashToken,
  refreshExpiry,
};
