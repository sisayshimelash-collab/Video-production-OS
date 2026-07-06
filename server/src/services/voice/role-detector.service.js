const logger = require('../../lib/logger');

/**
 * Role Detector Service
 * Detects speaker roles in script text and assigns appropriate voices
 */

/**
 * Extract role from scene text
 * Looks for [ROLE] markers at the start of text
 * 
 * Supported formats:
 * - [NARRATOR] Text here...
 * - [EXPERT] Text here...
 * - [HOST] Text here...
 * - [CHARACTER] Text here...
 * - [QUESTIONER] Text here...
 * 
 * @param {string} text - Scene text
 * @returns {Object} - { role: string|null, cleanText: string }
 */
function extractRoleFromText(text) {
  if (!text || typeof text !== 'string') {
    return { role: null, cleanText: text || '' };
  }

  // Match [ROLE] at the start of the text (case-insensitive)
  const rolePattern = /^\[([A-Z]+)\]\s*/i;
  const match = text.match(rolePattern);

  if (match) {
    const role = match[1].toLowerCase();
    const cleanText = text.replace(rolePattern, '').trim();
    
    // Validate role
    const validRoles = ['narrator', 'expert', 'host', 'character', 'questioner', 'default'];
    const normalizedRole = validRoles.includes(role) ? role : 'default';
    
    return {
      role: normalizedRole,
      cleanText: cleanText
    };
  }

  return {
    role: null,
    cleanText: text
  };
}

/**
 * Detect roles for all scenes in a script
 * @param {Array} scenes - Array of scene objects with 'text' property
 * @returns {Array} - Scenes with added 'detectedRole' and 'cleanText' properties
 */
function detectRolesInScenes(scenes) {
  if (!Array.isArray(scenes)) {
    logger.warn('detectRolesInScenes: scenes is not an array');
    return [];
  }

  return scenes.map((scene, index) => {
    const { role, cleanText } = extractRoleFromText(scene.text);
    
    if (role) {
      logger.debug(
        { sceneIndex: index, role, originalText: scene.text.substring(0, 50) },
        'Role detected in scene'
      );
    }

    return {
      ...scene,
      detectedRole: role,
      cleanText: cleanText // Text without role marker
    };
  });
}

/**
 * Analyze script and provide role distribution summary
 * @param {Array} scenes - Array of scenes with detectedRole
 * @returns {Object} - Role statistics
 */
function analyzeRoleDistribution(scenes) {
  const distribution = {
    total: scenes.length,
    withRoles: 0,
    withoutRoles: 0,
    roleBreakdown: {}
  };

  scenes.forEach(scene => {
    if (scene.detectedRole) {
      distribution.withRoles++;
      distribution.roleBreakdown[scene.detectedRole] = 
        (distribution.roleBreakdown[scene.detectedRole] || 0) + 1;
    } else {
      distribution.withoutRoles++;
    }
  });

  return distribution;
}

/**
 * Validate that all detected roles have corresponding voices in pool
 * @param {Array} scenes - Scenes with detectedRole
 * @param {Array} voicePool - Available voices for niche
 * @returns {Object} - { valid: boolean, missingRoles: [], availableRoles: [] }
 */
function validateRoleCoverage(scenes, voicePool) {
  const detectedRoles = new Set();
  const availableRoles = new Set();

  scenes.forEach(scene => {
    if (scene.detectedRole) {
      detectedRoles.add(scene.detectedRole);
    }
  });

  voicePool.forEach(voice => {
    if (voice.is_active) {
      availableRoles.add(voice.voice_role);
    }
  });

  const missingRoles = [...detectedRoles].filter(role => !availableRoles.has(role));
  
  return {
    valid: missingRoles.length === 0,
    missingRoles,
    availableRoles: [...availableRoles],
    detectedRoles: [...detectedRoles]
  };
}

/**
 * Generate example script with role markers
 * @returns {string} - Example script text
 */
function getExampleScript() {
  return `[NARRATOR] Welcome to today's exploration of artificial intelligence.

[EXPERT] AI has transformed how we process information and make decisions.

[NARRATOR] But what exactly is artificial intelligence?

[EXPERT] At its core, AI is about creating systems that can learn from data and improve over time.

[NARRATOR] Let's break this down with a simple example.

[EXPERT] Think of a chess-playing computer. It doesn't just follow fixed rules - it learns from millions of games.

[NARRATOR] This ability to learn is what makes AI so powerful.`;
}

module.exports = {
  extractRoleFromText,
  detectRolesInScenes,
  analyzeRoleDistribution,
  validateRoleCoverage,
  getExampleScript
};
