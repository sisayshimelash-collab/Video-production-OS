'use strict';

const { pool } = require('../db/connection');

/**
 * Get all videos for a user
 * @param {number} userId - User ID
 * @returns {Promise<Array>} Array of video records
 */
async function getAllVideos(userId) {
  const [videos] = await pool.query(
    `SELECT 
      id,
      job_id as jobId,
      user_id as userId,
      title,
      script,
      video_mode as videoMode,
      voice_model as voiceModel,
      file_size as fileSize,
      duration_seconds as durationSeconds,
      niche_id as nicheId,
      niche_name as nicheName,
      created_at as createdAt,
      updated_at as updatedAt
    FROM videos
    WHERE user_id = ?
    ORDER BY created_at DESC`,
    [userId]
  );

  return videos;
}

/**
 * Get video by ID (with user ownership check)
 * @param {number} id - Video ID
 * @param {number} userId - User ID
 * @returns {Promise<Object|null>} Video record or null
 */
async function getVideoById(id, userId) {
  const [videos] = await pool.query(
    `SELECT 
      id,
      job_id as jobId,
      user_id as userId,
      title,
      script,
      video_mode as videoMode,
      voice_model as voiceModel,
      file_size as fileSize,
      duration_seconds as durationSeconds,
      niche_id as nicheId,
      niche_name as nicheName,
      created_at as createdAt,
      updated_at as updatedAt
    FROM videos
    WHERE id = ? AND user_id = ?`,
    [id, userId]
  );

  return videos[0] || null;
}

/**
 * Get video by job ID (with user ownership check)
 * @param {string} jobId - Job ID
 * @param {number} userId - User ID
 * @returns {Promise<Object|null>} Video record or null
 */
async function getVideoByJobId(jobId, userId) {
  const [videos] = await pool.query(
    `SELECT 
      id,
      job_id as jobId,
      user_id as userId,
      title,
      script,
      video_mode as videoMode,
      voice_model as voiceModel,
      file_size as fileSize,
      duration_seconds as durationSeconds,
      niche_id as nicheId,
      niche_name as nicheName,
      created_at as createdAt,
      updated_at as updatedAt
    FROM videos
    WHERE job_id = ? AND user_id = ?`,
    [jobId, userId]
  );

  return videos[0] || null;
}

/**
 * Create new video record
 * @param {Object} data - Video data
 * @returns {Promise<Object>} Created video record
 */
async function createVideo(data) {
  const {
    jobId,
    userId,
    title,
    script,
    videoMode,
    voiceModel,
    fileSize,
    durationSeconds,
    nicheId,
    nicheName
  } = data;

  const [result] = await pool.query(
    `INSERT INTO videos 
    (job_id, user_id, title, script, video_mode, voice_model, file_size, duration_seconds, niche_id, niche_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [jobId, userId, title, script, videoMode, voiceModel, fileSize, durationSeconds, nicheId, nicheName]
  );

  return await getVideoById(result.insertId, userId);
}

/**
 * Update video record
 * @param {string} jobId - Job ID
 * @param {number} userId - User ID
 * @param {Object} updates - Fields to update
 * @returns {Promise<Object>} Updated video record
 */
async function updateVideo(jobId, userId, updates) {
  const allowedFields = ['title', 'file_size', 'duration_seconds'];
  const updateFields = [];
  const values = [];

  for (const [key, value] of Object.entries(updates)) {
    const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
    if (allowedFields.includes(snakeKey)) {
      updateFields.push(`${snakeKey} = ?`);
      values.push(value);
    }
  }

  if (updateFields.length === 0) {
    return await getVideoByJobId(jobId, userId);
  }

  values.push(jobId, userId);

  await pool.query(
    `UPDATE videos SET ${updateFields.join(', ')} WHERE job_id = ? AND user_id = ?`,
    values
  );

  return await getVideoByJobId(jobId, userId);
}

/**
 * Delete video record (hard delete)
 * @param {string} jobId - Job ID
 * @param {number} userId - User ID
 * @returns {Promise<boolean>} Success status
 */
async function deleteVideo(jobId, userId) {
  const [result] = await pool.query(
    'DELETE FROM videos WHERE job_id = ? AND user_id = ?',
    [jobId, userId]
  );

  return result.affectedRows > 0;
}

/**
 * Get video statistics for a user
 * @param {number} userId - User ID
 * @returns {Promise<Object>} Statistics object
 */
async function getVideoStats(userId) {
  const [stats] = await pool.query(
    `SELECT 
      COUNT(*) as totalVideos,
      SUM(file_size) as totalSize,
      SUM(duration_seconds) as totalDuration,
      COUNT(DISTINCT niche_id) as nicheCount
    FROM videos
    WHERE user_id = ?`,
    [userId]
  );

  return stats[0] || {
    totalVideos: 0,
    totalSize: 0,
    totalDuration: 0,
    nicheCount: 0
  };
}

module.exports = {
  getAllVideos,
  getVideoById,
  getVideoByJobId,
  createVideo,
  updateVideo,
  deleteVideo,
  getVideoStats
};
