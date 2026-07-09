/**
 * Authentication Middleware
 * 
 * Protects routes by verifying JWT tokens
 */

const { verifyToken, getUserById } = require('../../services/auth/auth.service');
const logger = require('../../lib/logger');

/**
 * Middleware to require authentication
 * 
 * Extracts JWT from Authorization header and verifies it
 * Attaches user to req.user if valid
 */
async function requireAuth(req, res, next) {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'No token provided',
        message: 'Authentication required. Please login.',
      });
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Verify token
    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (error) {
      return res.status(401).json({
        error: 'Invalid token',
        message: 'Your session has expired. Please login again.',
      });
    }

    // Check token type
    if (decoded.type !== 'access') {
      return res.status(401).json({
        error: 'Invalid token type',
        message: 'Please use an access token.',
      });
    }

    // Get user from database
    const user = await getUserById(decoded.userId);
    
    if (!user) {
      return res.status(401).json({
        error: 'User not found',
        message: 'User account not found or disabled.',
      });
    }

    // Attach user to request
    req.user = user;
    req.userId = user.id;

    next();

  } catch (error) {
    logger.error({ error: error.message }, 'Auth middleware error');
    
    return res.status(500).json({
      error: 'Authentication error',
      message: 'An error occurred during authentication.',
    });
  }
}

/**
 * Optional authentication middleware
 * 
 * Attaches user if token is provided but doesn't require it
 * Useful for routes that work differently for logged-in users
 */
async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(); // No token, continue without user
    }

    const token = authHeader.substring(7);

    // Try to verify token
    try {
      const decoded = verifyToken(token);
      
      if (decoded.type === 'access') {
        const user = await getUserById(decoded.userId);
        if (user) {
          req.user = user;
          req.userId = user.id;
        }
      }
    } catch (error) {
      // Invalid token, but we don't fail the request
      logger.warn({ error: error.message }, 'Invalid token in optional auth');
    }

    next();

  } catch (error) {
    logger.error({ error: error.message }, 'Optional auth middleware error');
    next(); // Continue even if error
  }
}

/**
 * Require specific user tier
 * 
 * @param {string} minTier - Minimum tier required ('free' or 'premium')
 */
function requireTier(minTier = 'free') {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'Please login to access this resource.',
      });
    }

    const tierLevels = { free: 0, premium: 1 };
    const userLevel = tierLevels[req.user.tier] || 0;
    const requiredLevel = tierLevels[minTier] || 0;

    if (userLevel < requiredLevel) {
      return res.status(403).json({
        error: 'Upgrade required',
        message: `This feature requires ${minTier} tier.`,
      });
    }

    next();
  };
}

module.exports = {
  requireAuth,
  optionalAuth,
  requireTier,
};
