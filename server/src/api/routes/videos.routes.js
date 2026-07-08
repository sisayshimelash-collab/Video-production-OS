'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const { ValidationError } = require('../../lib/errors');
const jobManager = require('../../jobs/job.manager');
const config = require('../../config');
const logger = require('../../lib/logger');

const router = express.Router();

/**
 * Helper: Generate a title from script using Gemini AI
 * Falls back to first 50 chars if Gemini unavailable
 */
async function generateTitleFromScript(script, jobId) {
  const log = logger.child({ jobId });
  
  try {
    // Only try Gemini if API key is configured
    if (!config.gemini?.apiKey) {
      log.info('No Gemini API key, using fallback title');
      return script.substring(0, 50).trim() + '...';
    }

    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(config.gemini.apiKey);
    
    // Use fast model for title generation
    const model = genAI.getGenerativeModel({ 
      model: 'gemini-2.0-flash-exp',
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 20,
      }
    });

    const prompt = `Generate a short, catchy title (5-8 words max) for this video script. Return ONLY the title, no quotes, no extra text:\n\n${script.substring(0, 500)}`;
    
    const result = await model.generateContent(prompt);
    const response = result.response;
    const title = response.text().trim().replace(/^["']|["']$/g, '');
    
    log.info({ title }, 'Generated title with Gemini');
    return title;
    
  } catch (err) {
    log.warn({ error: err.message }, 'Failed to generate title with Gemini, using fallback');
    return script.substring(0, 50).trim() + '...';
  }
}

/**
 * GET /api/videos
 * List all completed videos with metadata
 * 
 * Query params:
 * - page: number (default: 1)
 * - limit: number (default: 10, max: 50)
 * 
 * Returns: {
 *   videos: [{jobId, title, videoMode, createdAt, duration, fileSize, thumbnailUrl}],
 *   total: number,
 *   page: number,
 *   totalPages: number
 * }
 */
router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 10));
    
    const allJobs = jobManager.getAllJobs();
    
    // Filter only completed jobs with exported videos
    const completedJobs = allJobs
      .filter(job => job.status === 'COMPLETE' && job.outputPath)
      .map(job => {
        const videoPath = path.join(config.storage.exports, job.id, 'video.mp4');
        const exists = fs.existsSync(videoPath);
        
        if (!exists) return null;
        
        const stats = fs.statSync(videoPath);
        
        return {
          jobId: job.id,
          title: job.title || job.script?.substring(0, 50) + '...' || 'Untitled Video',
          videoMode: job.videoMode || 'documentary',
          nicheId: job.nicheId || null, // ← ADD THIS: Include nicheId from job state
          nicheName: job.nicheName || null, // ← ADD THIS: Include niche name
          createdAt: job.createdAt || stats.birthtime,
          fileSize: stats.size,
          videoUrl: `/api/videos/${job.id}/stream`,
          downloadUrl: `/api/videos/${job.id}/download`,
        };
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); // Newest first
    
    // Pagination
    const total = completedJobs.length;
    const totalPages = Math.ceil(total / limit);
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const videos = completedJobs.slice(startIndex, endIndex);
    
    res.json({
      videos,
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
 * Get detailed information about a specific video
 */
router.get('/:jobId', (req, res, next) => {
  try {
    const { jobId } = req.params;
    const job = jobManager.getJob(jobId);
    
    if (!job) {
      return res.status(404).json({ error: 'Video not found' });
    }
    
    if (job.status !== 'COMPLETE' || !job.outputPath) {
      return res.status(404).json({ error: 'Video not ready or not found' });
    }
    
    const videoPath = path.join(config.storage.exports, jobId, 'video.mp4');
    
    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ error: 'Video file not found' });
    }
    
    const stats = fs.statSync(videoPath);
    
    res.json({
      jobId: job.id,
      title: job.title || job.script?.substring(0, 50) + '...' || 'Untitled Video',
      script: job.script,
      videoMode: job.videoMode || 'documentary',
      voiceModel: job.voiceModel,
      createdAt: job.createdAt || stats.birthtime,
      fileSize: stats.size,
      sceneCount: job.manifest?.scenes?.length || 0,
      videoUrl: `/api/videos/${jobId}/stream`,
      downloadUrl: `/api/videos/${jobId}/download`,
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/videos/:jobId/title
 * Generate or update title for a video using Gemini AI
 * 
 * Body: { regenerate?: boolean }
 */
router.post('/:jobId/title', async (req, res, next) => {
  try {
    const { jobId } = req.params;
    const { regenerate } = req.body;
    
    const job = jobManager.getJob(jobId);
    
    if (!job) {
      return res.status(404).json({ error: 'Video not found' });
    }
    
    // If title exists and not forcing regenerate, return existing
    if (job.title && !regenerate) {
      return res.json({ title: job.title });
    }
    
    if (!job.script) {
      return res.status(400).json({ error: 'No script available for title generation' });
    }
    
    // Generate title
    const title = await generateTitleFromScript(job.script, jobId);
    
    // Update job state
    job.title = title;
    jobManager.updateJob(jobId, { title });
    
    res.json({ title });
    
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/videos/:jobId/stream
 * Stream video file (for preview player)
 */
router.get('/:jobId/stream', (req, res, next) => {
  try {
    const { jobId } = req.params;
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
router.get('/:jobId/download', (req, res, next) => {
  try {
    const { jobId } = req.params;
    const job = jobManager.getJob(jobId);
    const videoPath = path.join(config.storage.exports, jobId, 'video.mp4');
    
    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ error: 'Video file not found' });
    }
    
    // Use title for filename if available
    const title = job?.title || 'video';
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
router.delete('/:jobId', (req, res, next) => {
  try {
    const { jobId } = req.params;
    const job = jobManager.getJob(jobId);
    
    if (!job) {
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
    
    // Remove from job manager
    jobManager.deleteJob(jobId);
    
    res.json({ 
      success: true,
      message: 'Video and job data deleted successfully',
      jobId 
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/videos
 * Bulk delete - clear all videos and assets
 * 
 * Query params:
 * - confirmToken: string (required, must be "DELETE_ALL_VIDEOS")
 */
router.delete('/', (req, res, next) => {
  try {
    const { confirmToken } = req.query;
    
    // Require confirmation to prevent accidental deletion
    if (confirmToken !== 'DELETE_ALL_VIDEOS') {
      throw new ValidationError('Confirmation token required. Set confirmToken=DELETE_ALL_VIDEOS');
    }
    
    const allJobs = jobManager.getAllJobs();
    let deletedCount = 0;
    let freedBytes = 0;
    const errors = [];
    
    // Helper to calculate directory size
    function getDirectorySize(dirPath) {
      let size = 0;
      try {
        if (!fs.existsSync(dirPath)) return 0;
        
        const files = fs.readdirSync(dirPath, { withFileTypes: true });
        for (const file of files) {
          const filePath = path.join(dirPath, file.name);
          
          if (file.isDirectory()) {
            size += getDirectorySize(filePath);
          } else {
            const stats = fs.statSync(filePath);
            size += stats.size;
          }
        }
      } catch (err) {
        // Ignore errors in size calculation
      }
      return size;
    }
    
    for (const job of allJobs) {
      try {
        const videoDir = path.join(config.storage.exports, job.id);
        const jobDir = path.join(config.storage.jobs, job.id);
        
        // Calculate sizes
        const videoSize = getDirectorySize(videoDir);
        const jobSize = getDirectorySize(jobDir);
        const totalSize = videoSize + jobSize;
        
        // Delete directories
        if (fs.existsSync(videoDir)) {
          fs.rmSync(videoDir, { recursive: true, force: true });
        }
        
        if (fs.existsSync(jobDir)) {
          fs.rmSync(jobDir, { recursive: true, force: true });
        }
        
        // Remove from job manager
        jobManager.deleteJob(job.id);
        
        deletedCount++;
        freedBytes += totalSize;
        
      } catch (err) {
        errors.push({
          jobId: job.id,
          error: err.message
        });
        logger.error({ jobId: job.id, error: err.message }, 'Failed to delete job');
      }
    }
    
    const freedMB = (freedBytes / (1024 * 1024)).toFixed(2);
    const freedGB = (freedBytes / (1024 * 1024 * 1024)).toFixed(2);
    
    logger.info({
      deletedCount,
      freedBytes,
      freedMB,
      freedGB,
      errorCount: errors.length
    }, 'Bulk delete completed');
    
    res.json({
      success: true,
      message: `Deleted ${deletedCount} jobs and freed ${freedGB} GB`,
      deletedCount,
      freedBytes,
      freedMB: parseFloat(freedMB),
      freedGB: parseFloat(freedGB),
      errors: errors.length > 0 ? errors : undefined
    });
    
  } catch (err) {
    next(err);
  }
});

module.exports = router;
