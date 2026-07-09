"use strict";

const { pool } = require('../db/connection');

/**
 * Get all active niches with their active prompts
 * @param {number} userId - User ID to filter niches
 */
async function getAllNiches(userId) {
  const [niches] = await pool.query(`
    SELECT 
      n.id,
      n.name,
      n.description,
      n.icon,
      n.voice_provider as voiceProvider,
      n.voice_name as voiceName,
      n.voice_reference_id as voiceReferenceId,
      n.default_music_id as defaultMusicId,
      n.music_volume as musicVolume,
      n.music_fade_in_seconds as musicFadeInSeconds,
      n.music_fade_out_seconds as musicFadeOutSeconds,
      n.visual_mode as visualMode,
      n.character_description as characterDescription,
      n.character_model as characterModel,
      n.character_seed as characterSeed,
      n.character_style as characterStyle,
      n.character_negative_prompt as characterNegativePrompt,
      n.consistency_strength as consistencyStrength,
      n.is_active as isActive,
      n.created_at as createdAt,
      n.updated_at as updatedAt
    FROM niches n
    WHERE n.is_active = TRUE AND n.user_id = ?
    ORDER BY n.name ASC
  `, [userId]);

  // Fetch active prompt for each niche
  for (const niche of niches) {
    const [prompts] = await pool.query(`
      SELECT 
        id,
        version,
        prompt_text as promptText,
        notes,
        created_at as createdAt,
        updated_at as updatedAt
      FROM niche_prompts
      WHERE niche_id = ? AND is_active = TRUE
      LIMIT 1
    `, [niche.id]);

    niche.activePrompt = prompts[0] || null;
  }

  return niches;
}

/**
 * Get single niche by ID
 * @param {number} id - Niche ID
 * @param {number} userId - User ID to verify ownership (optional for backward compatibility)
 */
async function getNicheById(id, userId = null) {
  const query = userId
    ? `SELECT 
        id,
        name,
        description,
        icon,
        voice_provider as voiceProvider,
        voice_name as voiceName,
        voice_reference_id as voiceReferenceId,
        default_music_id as defaultMusicId,
        music_volume as musicVolume,
        music_fade_in_seconds as musicFadeInSeconds,
        music_fade_out_seconds as musicFadeOutSeconds,
        visual_mode as visualMode,
        character_description as characterDescription,
        character_model as characterModel,
        character_seed as characterSeed,
        character_style as characterStyle,
        character_negative_prompt as characterNegativePrompt,
        consistency_strength as consistencyStrength,
        is_active as isActive,
        created_at as createdAt,
        updated_at as updatedAt
      FROM niches
      WHERE id = ? AND user_id = ?`
    : `SELECT 
        id,
        name,
        description,
        icon,
        voice_provider as voiceProvider,
        voice_name as voiceName,
        voice_reference_id as voiceReferenceId,
        default_music_id as defaultMusicId,
        music_volume as musicVolume,
        music_fade_in_seconds as musicFadeInSeconds,
        music_fade_out_seconds as musicFadeOutSeconds,
        visual_mode as visualMode,
        character_description as characterDescription,
        character_model as characterModel,
        character_seed as characterSeed,
        character_style as characterStyle,
        character_negative_prompt as characterNegativePrompt,
        consistency_strength as consistencyStrength,
        is_active as isActive,
        created_at as createdAt,
        updated_at as updatedAt
      FROM niches
      WHERE id = ?`;

  const params = userId ? [id, userId] : [id];
  const [niches] = await pool.query(query, params);

  if (niches.length === 0) return null;

  const niche = niches[0];

  // Fetch active prompt
  const [prompts] = await pool.query(`
    SELECT 
      id,
      version,
      prompt_text as promptText,
      notes,
      is_active as isActive,
      created_at as createdAt,
      updated_at as updatedAt
    FROM niche_prompts
    WHERE niche_id = ? AND is_active = TRUE
    LIMIT 1
  `, [id]);

  niche.activePrompt = prompts[0] || null;

  return niche;
}

/**
 * Create new niche with initial prompt
 * @param {number} userId - User ID who owns this niche
 */
async function createNiche({ 
  userId,  // NEW: Required user_id
  name, description, icon, voiceProvider, voiceName, voiceReferenceId, 
  defaultMusicId, musicVolume, musicFadeInSeconds, musicFadeOutSeconds, 
  visualMode, characterDescription, characterModel, characterSeed, 
  characterStyle, characterNegativePrompt, consistencyStrength,
  initialPrompt, notes 
}) {
  const connection = await pool.getConnection();
  
  try {
    await connection.beginTransaction();

    // Insert niche with music configuration AND AI generation fields AND user_id
    const [nicheResult] = await connection.query(
      `INSERT INTO niches 
       (user_id, name, description, icon, voice_provider, voice_name, voice_reference_id, 
        default_music_id, music_volume, music_fade_in_seconds, music_fade_out_seconds,
        visual_mode, character_description, character_model, character_seed,
        character_style, character_negative_prompt, consistency_strength) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, name, description, icon || '📁', voiceProvider || 'edge-tts', voiceName, voiceReferenceId, 
       defaultMusicId, musicVolume, musicFadeInSeconds, musicFadeOutSeconds,
       visualMode || 'stock', characterDescription, characterModel || 'flux', characterSeed,
       characterStyle, characterNegativePrompt, consistencyStrength || 'high']
    );

    const nicheId = nicheResult.insertId;

    // Insert initial prompt
    await connection.query(
      'INSERT INTO niche_prompts (niche_id, version, prompt_text, is_active, notes) VALUES (?, ?, ?, ?, ?)',
      [nicheId, 'v1.0', initialPrompt, true, notes || 'Initial version']
    );

    await connection.commit();
    connection.release();

    return await getNicheById(nicheId, userId);
  } catch (error) {
    await connection.rollback();
    connection.release();
    throw error;
  }
}

/**
 * Update niche metadata (name, description, icon, voice config, music config, AI generation settings)
 */
async function updateNiche(id, { 
  name, description, icon, voiceProvider, voiceName, voiceReferenceId, 
  defaultMusicId, musicVolume, musicFadeInSeconds, musicFadeOutSeconds,
  visualMode, characterDescription, characterModel, characterSeed,
  characterStyle, characterNegativePrompt, consistencyStrength
}) {
  await pool.query(
    `UPDATE niches 
     SET name = ?, description = ?, icon = ?, voice_provider = ?, voice_name = ?, voice_reference_id = ?,
         default_music_id = ?, music_volume = ?, music_fade_in_seconds = ?, music_fade_out_seconds = ?,
         visual_mode = ?, character_description = ?, character_model = ?, character_seed = ?,
         character_style = ?, character_negative_prompt = ?, consistency_strength = ?
     WHERE id = ?`,
    [name, description, icon, voiceProvider, voiceName, voiceReferenceId, 
     defaultMusicId, musicVolume, musicFadeInSeconds, musicFadeOutSeconds,
     visualMode, characterDescription, characterModel, characterSeed,
     characterStyle, characterNegativePrompt, consistencyStrength, id]
  );

  return await getNicheById(id);
}

/**
 * Soft delete niche (set is_active = false and append timestamp to name to free up the name)
 */
async function deleteNiche(id) {
  // Append deletion timestamp to name to free it up for reuse
  const timestamp = Date.now();
  await pool.query(
    'UPDATE niches SET is_active = FALSE, name = CONCAT(name, " [deleted-", ?, "]") WHERE id = ?',
    [timestamp, id]
  );
  return true;
}

module.exports = {
  getAllNiches,
  getNicheById,
  createNiche,
  updateNiche,
  deleteNiche
};
