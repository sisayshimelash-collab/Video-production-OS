'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const { requireAuth } = require('../middleware/auth.middleware');
const { pool } = require('../../db/connection');
const config = require('../../config');
const logger = require('../../lib/logger');
const jobManager = require('../../jobs/job.manager');
const { canReadJob, canDeleteFromJob, isSafeSegment } = require('../../lib/ownership');

const router = express.Router();

// Protect all asset routes with authentication
router.use(requireAuth);

/**
 * Helper: Get user's video job IDs from database
 * @param {number} userId - User ID
 * @returns {Promise<Set<string>>} Set of job IDs owned by user
 */
async function getUserJobIds(userId) {
  const [videos] = await pool.query(
    'SELECT DISTINCT job_id FROM videos WHERE user_id = ? AND job_id IS NOT NULL',
    [userId]
  );
  return new Set(videos.map(v => v.job_id));
}

/** The job, or null when the id is malformed, missing or unreadable. */
function findJob(jobId) {
  if (!isSafeSegment(jobId)) return null;
  try { return jobManager.getJob(jobId); } catch { return null; }
}

/** Absolute path of an asset the user may read, or null (callers answer 404 either way). */
function readableAssetPath({ jobId, filename }, userId) {
  if (!isSafeSegment(filename) || !canReadJob(findJob(jobId), userId)) return null;
  const filePath = path.join(config.storage.jobs, jobId, 'assets', filename);
  return fs.existsSync(filePath) ? filePath : null;
}

/**
 * Helper: Scan all job directories to find cached assets
 * Returns array of asset metadata filtered by user
 * @param {number} userId - User ID for filtering
 */
async function scanAllAssets(userId) {
  const assets = [];
  const jobsDir = config.storage.jobs;
  
  if (!fs.existsSync(jobsDir)) {
    return assets;
  }
  
  // Get job IDs that belong to this user
  const userJobIds = await getUserJobIds(userId);
  
  const jobDirs = fs.readdirSync(jobsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory());
  
  for (const jobDir of jobDirs) {
    const jobId = jobDir.name;
    
    // Skip jobs that don't belong to this user
    if (!userJobIds.has(jobId)) {
      continue;
    }
    
    const assetsDir = path.join(jobsDir, jobId, 'assets');
    
    if (!fs.existsSync(assetsDir)) continue;
    
    // Read state.json to get job metadata
    let jobTitle = 'Untitled';
    let jobCreatedAt = null;
    let jobVideoMode = 'documentary';
    
    try {
      const statePath = path.join(jobsDir, jobId, 'state.json');
      if (fs.existsSync(statePath)) {
        const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
        jobTitle = state.title || state.script?.substring(0, 30) + '...' || 'Untitled';
        jobCreatedAt = state.createdAt;
        jobVideoMode = state.videoMode || 'documentary';
      }
    } catch (err) {
      // Skip if can't read state
    }
    
    // Scan asset files
    const files = fs.readdirSync(assetsDir);
    
    for (const filename of files) {
      const ext = path.extname(filename).toLowerCase();
      
      // Only include images and videos
      if (!['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mov'].includes(ext)) {
        continue;
      }
      
      const filePath = path.join(assetsDir, filename);
      const stats = fs.statSync(filePath);
      
      // Determine asset type and metadata from filename
      // Formats: scene_0_0.jpg, scene_1_bg.mp4, etc.
      const match = filename.match(/scene_(\d+)_(\w+)\./);
      const sceneIndex = match ? parseInt(match[1]) : null;
      const assetType = match ? match[2] : 'unknown';
      
      assets.push({
        id: `${jobId}/${filename}`,
        jobId,
        jobTitle,
        jobVideoMode,
        jobCreatedAt,
        filename,
        type: ext === '.mp4' || ext === '.mov' ? 'video' : 'image',
        format: ext.substring(1), // Remove dot
        size: stats.size,
        createdAt: stats.birthtime,
        modifiedAt: stats.mtime,
        sceneIndex,
        assetType, // 0=entity image, bg=background video, etc.
        thumbnailUrl: ext !== '.mp4' && ext !== '.mov' 
          ? `/api/assets/${jobId}/${filename}`
          : null,
        previewUrl: `/api/assets/${jobId}/${filename}`,
        downloadUrl: `/api/assets/${jobId}/${filename}/download`,
      });
    }
  }
  
  // Sort by creation date, newest first
  return assets.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Helper: Scan entity caches across all jobs (filtered by user)
 * Returns array of cached entity mappings
 * @param {number} userId - User ID for filtering
 */
async function scanEntityCaches(userId) {
  const entityMappings = [];
  const jobsDir = config.storage.jobs;
  
  if (!fs.existsSync(jobsDir)) {
    return entityMappings;
  }
  
  // Get job IDs that belong to this user
  const userJobIds = await getUserJobIds(userId);
  
  const jobDirs = fs.readdirSync(jobsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory());
  
  for (const jobDir of jobDirs) {
    const jobId = jobDir.name;
    
    // Skip jobs that don't belong to this user
    if (!userJobIds.has(jobId)) {
      continue;
    }
    
    const cachePath = path.join(jobsDir, jobId, 'entity-cache.json');
    
    if (!fs.existsSync(cachePath)) continue;
    
    try {
      const cacheData = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      
      // Extract entity→image mappings
      if (cacheData.images) {
        for (const [entityName, imageData] of Object.entries(cacheData.images)) {
          entityMappings.push({
            id: `${jobId}/${entityName}`,
            jobId,
            entityName,
            provider: imageData.provider || 'wikimedia',
            url: imageData.url,
            author: imageData.author,
            licenseType: imageData.licenseType,
            attribution: imageData.attribution,
            width: imageData.width,
            height: imageData.height,
            cachedAt: imageData.cachedAt,
            expiresAt: imageData.expiresAt,
            isExpired: new Date(imageData.expiresAt) < new Date(),
          });
        }
      }
    } catch (err) {
      // Skip corrupted cache files
      logger.warn({ jobId, error: err.message }, 'Failed to read entity cache');
    }
  }
  
  // Sort by cache date, newest first
  return entityMappings.sort((a, b) => new Date(b.cachedAt) - new Date(a.cachedAt));
}

/**
 * GET /api/assets
 * List all cached assets with metadata (filtered by user)
 * 
 * Query params:
 * - type: 'file' | 'entity' | 'all' (default: 'all')
 * - format: 'image' | 'video' | 'all' (default: 'all')
 * - page: number (default: 1)
 * - limit: number (default: 20, max: 100)
 */
router.get('/', async (req, res, next) => {
  try {
    const typeFilter = req.query.type || 'all'; // file, entity, all
    const formatFilter = req.query.format || 'all'; // image, video, all
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    
    let fileAssets = [];
    let entityCaches = [];
    
    // Scan file assets (filtered by user)
    if (typeFilter === 'all' || typeFilter === 'file') {
      fileAssets = await scanAllAssets(req.userId);
      
      // Apply format filter
      if (formatFilter !== 'all') {
        fileAssets = fileAssets.filter(asset => asset.type === formatFilter);
      }
    }
    
    // Scan entity caches (filtered by user)
    if (typeFilter === 'all' || typeFilter === 'entity') {
      entityCaches = await scanEntityCaches(req.userId);
    }
    
    // Calculate stats
    const stats = {
      totalFileAssets: fileAssets.length,
      totalEntityCaches: entityCaches.length,
      images: fileAssets.filter(a => a.type === 'image').length,
      videos: fileAssets.filter(a => a.type === 'video').length,
      totalSize: fileAssets.reduce((sum, a) => sum + a.size, 0),
      expiredCaches: entityCaches.filter(e => e.isExpired).length,
    };
    
    // Pagination for file assets only (entity caches shown separately)
    const totalFiles = fileAssets.length;
    const totalPages = Math.ceil(totalFiles / limit);
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const paginatedFiles = fileAssets.slice(startIndex, endIndex);
    
    res.json({
      stats,
      files: paginatedFiles,
      entityCaches: typeFilter === 'entity' || typeFilter === 'all' ? entityCaches : [],
      pagination: {
        page,
        limit,
        totalFiles,
        totalPages,
      },
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/assets/:jobId/:filename
 * Serve asset file (for preview/thumbnail)
 */
router.get('/:jobId/:filename', (req, res, next) => {
  try {
    const { filename } = req.params;
    const filePath = readableAssetPath(req.params, req.userId);
    
    if (!filePath) {
      return res.status(404).json({ error: 'Asset not found' });
    }
    
    // Determine content type
    const ext = path.extname(filename).toLowerCase();
    const contentTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
    };
    
    const contentType = contentTypes[ext] || 'application/octet-stream';
    
    // For videos, support range requests
    if (ext === '.mp4' || ext === '.mov') {
      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const range = req.headers.range;
      
      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunksize = (end - start) + 1;
        const file = fs.createReadStream(filePath, { start, end });
        
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
          'Content-Type': contentType,
        });
        
        file.pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Content-Type': contentType,
        });
        
        fs.createReadStream(filePath).pipe(res);
      }
    } else {
      // For images, just send the file
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=86400'); // Cache for 1 day
      fs.createReadStream(filePath).pipe(res);
    }
    
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/assets/:jobId/:filename/download
 * Download asset file
 */
router.get('/:jobId/:filename/download', (req, res, next) => {
  try {
    const { filename } = req.params;
    const filePath = readableAssetPath(req.params, req.userId);
    
    if (!filePath) {
      return res.status(404).json({ error: 'Asset not found' });
    }
    
    res.download(filePath, filename);
    
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/assets/clear/all
 * Clear all of the signed-in user's cached assets (dangerous operation)
 * IMPORTANT: This route must come BEFORE /:jobId/:filename to avoid path collision
 */
router.delete('/clear/all', async (req, res, next) => {
  try {
    const jobsDir = config.storage.jobs;
    
    if (!fs.existsSync(jobsDir)) {
      return res.json({ success: true, message: 'No assets to clear', deleted: 0 });
    }
    
    const libraryJobIds = await getUserJobIds(req.userId);
    let deletedCount = 0;
    let totalSize = 0;
    
    const jobDirs = fs.readdirSync(jobsDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory());
    
    for (const jobDir of jobDirs) {
      if (!canDeleteFromJob(findJob(jobDir.name), req.userId, libraryJobIds)) continue;
      const assetsDir = path.join(jobsDir, jobDir.name, 'assets');
      
      if (!fs.existsSync(assetsDir)) continue;
      
      const files = fs.readdirSync(assetsDir);
      
      for (const filename of files) {
        const filePath = path.join(assetsDir, filename);
        const stats = fs.statSync(filePath);
        totalSize += stats.size;
        fs.unlinkSync(filePath);
        deletedCount++;
      }
    }
    
    logger.info({ userId: req.userId, deletedCount, totalSize }, 'All cached assets cleared');
    
    res.json({
      success: true,
      message: `Cleared ${deletedCount} cached assets`,
      deletedCount,
      totalSize,
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/assets/:jobId/:filename
 * Delete a single asset file
 */
router.delete('/:jobId/:filename', async (req, res, next) => {
  try {
    const { jobId, filename } = req.params;
    const filePath = readableAssetPath(req.params, req.userId);
    
    if (!filePath || !canDeleteFromJob(findJob(jobId), req.userId, await getUserJobIds(req.userId))) {
      return res.status(404).json({ error: 'Asset not found' });
    }
    
    fs.unlinkSync(filePath);
    
    res.json({
      success: true,
      message: 'Asset deleted',
      jobId,
      filename,
    });
    
  } catch (err) {
    next(err);
  }
});

module.exports = router;
