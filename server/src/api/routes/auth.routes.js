/**
 * Authentication Routes
 * 
 * Handles user registration, login, logout, and token refresh
 */

'use strict';

const express = require('express');
const { body, validationResult } = require('express-validator');
const rateLimit = require('express-rate-limit');
const authService = require('../../services/auth/auth.service');
const { validatePasswordStrength } = require('../../services/auth/password.service');
const { requireAuth } = require('../middleware/auth.middleware');
const logger = require('../../lib/logger');

const router = express.Router();

// Rate limiting for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 requests per window
  message: 'Too many authentication attempts, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 registrations per hour per IP
  message: 'Too many accounts created, please try again later',
});

/**
 * POST /api/auth/register
 * Register a new user
 */
router.post(
  '/register',
  registerLimiter,
  [
    body('email').isEmail().normalizeEmail().withMessage('Invalid email address'),
    body('username').isLength({ min: 3, max: 30 }).matches(/^[a-zA-Z0-9_-]+$/)
      .withMessage('Username must be 3-30 characters (letters, numbers, _, -)'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
    body('fullName').optional().isLength({ max: 255 }).withMessage('Full name too long'),
  ],
  async (req, res) => {
    try {
      // Validate input
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          error: 'Validation failed',
          details: errors.array(),
        });
      }

      const { email, password, username, fullName } = req.body;

      // Validate password strength
      const passwordValidation = validatePasswordStrength(password);
      if (!passwordValidation.valid) {
        return res.status(400).json({
          error: 'Weak password',
          details: passwordValidation.errors,
        });
      }

      // Register user
      const result = await authService.register({
        email,
        password,
        username,
        fullName,
      });

      logger.info({ userId: result.user.id, email: result.user.email }, 'User registered');

      res.status(201).json({
        message: 'Registration successful',
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });

    } catch (error) {
      logger.error({ error: error.message }, 'Registration failed');

      if (error.message.includes('already')) {
        return res.status(409).json({
          error: 'Registration failed',
          message: error.message,
        });
      }

      res.status(400).json({
        error: 'Registration failed',
        message: error.message,
      });
    }
  }
);

/**
 * POST /api/auth/login
 * Login a user
 */
router.post(
  '/login',
  authLimiter,
  [
    body('emailOrUsername').notEmpty().withMessage('Email or username is required'),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  async (req, res) => {
    try {
      // Validate input
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          error: 'Validation failed',
          details: errors.array(),
        });
      }

      const { emailOrUsername, password } = req.body;

      // Login user
      const result = await authService.login(emailOrUsername, password);

      logger.info({ userId: result.user.id, email: result.user.email }, 'User logged in');

      res.json({
        message: 'Login successful',
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });

    } catch (error) {
      logger.warn({ emailOrUsername: req.body.emailOrUsername }, 'Login failed');

      // Don't reveal whether email/username exists
      res.status(401).json({
        error: 'Login failed',
        message: 'Invalid credentials',
      });
    }
  }
);

/**
 * POST /api/auth/refresh
 * Refresh access token using refresh token
 */
router.post(
  '/refresh',
  [
    body('refreshToken').notEmpty().withMessage('Refresh token is required'),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          error: 'Validation failed',
          details: errors.array(),
        });
      }

      const { refreshToken } = req.body;

      // Refresh tokens
      const result = await authService.refreshAccessToken(refreshToken);

      res.json({
        message: 'Token refreshed',
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });

    } catch (error) {
      logger.warn({ error: error.message }, 'Token refresh failed');

      res.status(401).json({
        error: 'Token refresh failed',
        message: error.message,
      });
    }
  }
);

/**
 * POST /api/auth/logout
 * Logout user (invalidate refresh token)
 */
router.post(
  '/logout',
  [
    body('refreshToken').optional(),
  ],
  async (req, res) => {
    try {
      const { refreshToken } = req.body;

      if (refreshToken) {
        await authService.logout(refreshToken);
      }

      res.json({
        message: 'Logout successful',
      });

    } catch (error) {
      logger.error({ error: error.message }, 'Logout failed');

      // Always return success for logout
      res.json({
        message: 'Logout successful',
      });
    }
  }
);

/**
 * GET /api/auth/me
 * Get current user info (requires authentication)
 */
router.get('/me', requireAuth, async (req, res) => {
  try {
    res.json({
      user: req.user,
    });
  } catch (error) {
    logger.error({ error: error.message }, 'Get current user failed');

    res.status(500).json({
      error: 'Failed to get user',
      message: error.message,
    });
  }
});

/**
 * GET /api/auth/check
 * Check if user is authenticated (doesn't require auth)
 */
router.get('/check', async (req, res) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.json({ authenticated: false });
  }

  try {
    const token = authHeader.substring(7);
    const decoded = authService.verifyToken(token);
    
    if (decoded.type === 'access') {
      const user = await authService.getUserById(decoded.userId);
      if (user) {
        return res.json({ authenticated: true, user });
      }
    }
    
    res.json({ authenticated: false });
  } catch (error) {
    res.json({ authenticated: false });
  }
});

module.exports = router;
