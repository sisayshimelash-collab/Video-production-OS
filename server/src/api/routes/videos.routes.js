'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const { requireAuth } = require('../middleware/auth.middleware');
const videoModel = require('../../models/video.model');
const config = require('../../config');
const logger = require('../../lib/logger');

const router = express.Router();

// Protect all video routes with authentication
router.use(requireAuth);

/**
 * GET /api/videos
 * List all completed videos with metadata from database
 * 
 * Query params:
 * - page: number (default: 1)
 * - limit: number (default: 50, max: 100)
 * - nicheId: number (optional filter by niche)
 */
router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
    const nicheId = req.query.nicheId ? parseInt(req.query.nicheId) : null;
    
    // Get videos from database (filtered by user)
    let videos = await videoModel.getAllVideos(req.userId);
    
    // Filter by niche if specified
    if (nicheId) {
      videos = videos.filter(v => v.nicheId === nicheId);
    }
    
    // Check if video files still exist and add URLs
    const videosWithUrls = videos
      .map(video => {
        const videoPath = path.join(config.storage.exports, video.jobId, 'video.mp4');
        const exists = fs.existsSync(videoPath);
        
        if (!exists) {
          logger.warn({ jobId: video.jobId }, 'Video file missing for database record');
          return null; // Skip videos where file is missing
        }
        
        return {
          ...video,
          videoUrl: `/videos/${video.jobId}/stream`,
          downloadUrl: `/videos/${video.jobId}/download`,
        };
      })
      .filter(Boolean);
    
    // Pagination
    const total = videosWithUrls.length;
    const totalPages = Math.ceil(total / limit);
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const paginatedVideos = videosWithUrls.slice(startIndex, endIndex);
    
    res.json({
      videos: paginatedVideos,
      total,
      page,
      limit,
      totalPages,
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/videos/:jobId
 * Get detailed information about a specific video from database
 */
router.get('/:jobId', async (req, res, next) => {
  try {
    const { jobId } = req.params;
    
    // Get video from database with user ownership check
    const video = await videoModel.getVideoByJobId(jobId, req.userId);
    
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    
    // Check if file still exists
    const videoPath = path.join(config.storage.exports, jobId, 'video.mp4');
    
    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ error: 'Video file not found' });
    }
    
    res.json({
      ...video,
      videoUrl: `/videos/${jobId}/stream`,
      downloadUrl: `/videos/${jobId}/download`,
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/videos/:jobId/title
 * Update title for a video in database
 * 
 * Body: { title: string }
 */
router.post('/:jobId/title', async (req, res, next) => {
  try {
    const { jobId } = req.params;
    const { title } = req.body;
    
    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }
    
    // Update video in database
    const video = await videoModel.updateVideo(jobId, req.userId, { title: title.trim() });
    
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    
    res.json({ title: video.title });
    
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/videos/:jobId/stream
 * Stream video file (for preview player)
 */
router.get('/:jobId/stream', async (req, res, next) => {
  try {
    const { jobId } = req.params;
    
    // Verify user owns this video
    const video = await videoModel.getVideoByJobId(jobId, req.userId);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    
    const videoPath = path.join(config.storage.exports, jobId, 'video.mp4');
    
    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ error: 'Video file not found' });
    }
    
    const stat = fs.statSync(videoPath);
    const fileSize = stat.size;
    const range = req.headers.range;
    
    if (range) {
      // Handle range requests for video seeking
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = (end - start) + 1;
      const file = fs.createReadStream(videoPath, { start, end });
      
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': 'video/mp4',
      });
      
      file.pipe(res);
    } else {
      // No range, send entire file
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': 'video/mp4',
      });
      
      fs.createReadStream(videoPath).pipe(res);
    }
    
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/videos/:jobId/download
 * Download video file (force download, not stream)
 */
router.get('/:jobId/download', async (req, res, next) => {
  try {
    const { jobId } = req.params;
    
    // Verify user owns this video
    const video = await videoModel.getVideoByJobId(jobId, req.userId);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    
    const videoPath = path.join(config.storage.exports, jobId, 'video.mp4');
    
    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ error: 'Video file not found' });
    }
    
    // Use title for filename
    const title = video.title || 'video';
    const filename = `${title.replace(/[^a-z0-9]/gi, '_')}_${jobId.substring(0, 8)}.mp4`;
    
    res.download(videoPath, filename);
    
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/videos/:jobId
 * Delete video and all associated job data
 */
router.delete('/:jobId', async (req, res, next) => {
  try {
    const { jobId } = req.params;
    
    // Check ownership via database
    const video = await videoModel.getVideoByJobId(jobId, req.userId);
    
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    
    // Delete exported video directory
    const videoDir = path.join(config.storage.exports, jobId);
    if (fs.existsSync(videoDir)) {
      fs.rmSync(videoDir, { recursive: true, force: true });
    }
    
    // Delete job directory (all generated assets)
    const jobDir = path.join(config.storage.jobs, jobId);
    if (fs.existsSync(jobDir)) {
      fs.rmSync(jobDir, { recursive: true, force: true });
    }
    
    // Remove from database
    await videoModel.deleteVideo(jobId, req.userId);
    
    logger.info({ jobId, userId: req.userId }, 'Video deleted');
    
    res.json({ 
      success: true,
      message: 'Video and job data deleted successfully',
      jobId 
    });
    
  } catch (err) {
    next(err);
  }
});

module.exports = router;
