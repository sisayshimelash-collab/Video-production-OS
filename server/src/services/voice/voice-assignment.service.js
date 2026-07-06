const voicePoolModel = require('../../models/voice-pool.model');
const roleDetector = require('./role-detector.service');
const logger = require('../../lib/logger');

/**
 * Voice Assignment Service
 * Assigns appropriate voices to scenes based on detected roles
 */

/**
 * Assign voices to all scenes based on role detection
 * @param {Array} scenes - Array of scene objects
 * @param {number} nicheId - Niche ID
 * @param {Object} options - Assignment options
 * @returns {Promise<Array>} - Scenes with assigned voice configurations
 */
async function assignVoicesToScenes(scenes, nicheId, options = {}) {
  const log = options.log || logger;
  
  try {
    // Step 1: Detect roles in all scenes
    const scenesWithRoles = roleDetector.detectRolesInScenes(scenes);
    
    // Step 2: Get voice pool for niche
    const voicePool = await voicePoolModel.getVoicePoolByNiche(nicheId);
    
    if (voicePool.length === 0) {
      log.warn({ nicheId }, 'No voices in voice pool - falling back to niche default voice');
      return scenes.map(scene => ({
        ...scene,
        assignedVoice: null, // Will use niche default
        voiceAssignmentReason: 'no_voice_pool'
      }));
    }

    // Step 3: Check if multi-voice setup exists
    const hasMultiVoice = voicePool.length > 1;
    
    if (!hasMultiVoice) {
      log.info({ nicheId }, 'Single voice in pool - using for all scenes');
      const singleVoice = voicePool[0];
      return scenes.map(scene => ({
        ...scene,
        assignedVoice: {
          provider: singleVoice.voice_provider,
          identifier: singleVoice.voice_identifier,
          displayName: singleVoice.voice_display_name,
          role: singleVoice.voice_role
        },
        voiceAssignmentReason: 'single_voice_pool'
      }));
    }

    // Step 4: Validate role coverage
    const coverage = roleDetector.validateRoleCoverage(scenesWithRoles, voicePool);
    
    if (coverage.missingRoles.length > 0) {
      log.warn(
        { missingRoles: coverage.missingRoles, availableRoles: coverage.availableRoles },
        'Some roles detected in script have no matching voice'
      );
    }

    // Step 5: Get default voice for fallback
    const defaultVoice = await voicePoolModel.getDefaultVoice(nicheId);

    // Step 6: Assign voices to each scene
    const scenesWithVoices = await Promise.all(
      scenesWithRoles.map(async (scene, index) => {
        let assignedVoice = null;
        let reason = 'default_fallback';

        if (scene.detectedRole) {
          // Try to find voice matching the detected role
          const roleVoice = await voicePoolModel.getVoicesByRole(nicheId, scene.detectedRole);
          
          if (roleVoice) {
            assignedVoice = {
              provider: roleVoice.voice_provider,
              identifier: roleVoice.voice_identifier,
              displayName: roleVoice.voice_display_name,
              role: roleVoice.voice_role
            };
            reason = `role_match:${scene.detectedRole}`;
          } else if (defaultVoice) {
            // No matching role, use default
            assignedVoice = {
              provider: defaultVoice.voice_provider,
              identifier: defaultVoice.voice_identifier,
              displayName: defaultVoice.voice_display_name,
              role: defaultVoice.voice_role
            };
            reason = `no_role_match:${scene.detectedRole}`;
          }
        } else if (defaultVoice) {
          // No role detected, use default voice
          assignedVoice = {
            provider: defaultVoice.voice_provider,
            identifier: defaultVoice.voice_identifier,
            displayName: defaultVoice.voice_display_name,
            role: defaultVoice.voice_role
          };
          reason = 'no_role_detected';
        }

        log.debug(
          { 
            sceneIndex: index, 
            detectedRole: scene.detectedRole, 
            assignedVoice: assignedVoice?.displayName,
            reason 
          },
          'Voice assigned to scene'
        );

        return {
          ...scene,
          text: scene.cleanText || scene.text, // Use cleaned text (without role marker)
          detectedRole: scene.detectedRole,
          assignedVoice,
          voiceAssignmentReason: reason
        };
      })
    );

    // Step 7: Log assignment summary
    const roleDistribution = roleDetector.analyzeRoleDistribution(scenesWithRoles);
    log.info(
      { 
        nicheId,
        totalScenes: scenes.length,
        scenesWithRoles: roleDistribution.withRoles,
        scenesWithoutRoles: roleDistribution.withoutRoles,
        roleBreakdown: roleDistribution.roleBreakdown,
        voicePoolSize: voicePool.length
      },
      'Voice assignment completed'
    );

    return scenesWithVoices;

  } catch (error) {
    log.error({ error, nicheId }, 'Error assigning voices to scenes');
    throw error;
  }
}

/**
 * Get voice assignment preview without actually assigning
 * Useful for UI preview before video generation
 * @param {string} scriptText - Full script text
 * @param {number} nicheId - Niche ID
 * @returns {Promise<Object>} - Preview with role distribution and voice assignments
 */
async function previewVoiceAssignments(scriptText, nicheId) {
  try {
    // Split script into scenes (simple sentence split)
    const sentences = scriptText
      .split(/[.!?]+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);

    const scenes = sentences.map(text => ({ text }));

    // Detect roles
    const scenesWithRoles = roleDetector.detectRolesInScenes(scenes);
    
    // Get voice pool
    const voicePool = await voicePoolModel.getVoicePoolByNiche(nicheId);
    
    // Analyze coverage
    const coverage = roleDetector.validateRoleCoverage(scenesWithRoles, voicePool);
    const distribution = roleDetector.analyzeRoleDistribution(scenesWithRoles);

    // Preview assignments
    const preview = scenesWithRoles.slice(0, 5).map(scene => ({
      text: scene.text.substring(0, 60) + '...',
      detectedRole: scene.detectedRole,
      voiceWillUse: scene.detectedRole 
        ? voicePool.find(v => v.voice_role === scene.detectedRole)?.voice_display_name || 'Default'
        : 'Default'
    }));

    return {
      valid: coverage.valid,
      totalScenes: scenes.length,
      roleDistribution: distribution,
      roleCoverage: coverage,
      voicePool: voicePool.map(v => ({
        displayName: v.voice_display_name,
        role: v.voice_role,
        provider: v.voice_provider
      })),
      exampleAssignments: preview
    };

  } catch (error) {
    logger.error({ error, nicheId }, 'Error previewing voice assignments');
    throw error;
  }
}

module.exports = {
  assignVoicesToScenes,
  previewVoiceAssignments
};
