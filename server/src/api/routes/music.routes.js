"use strict";

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const { spawn } = require('child_process');
const { requireAuth } = require('../middleware/auth.middleware');
const { 
  getAllMusic, 
  getMusicById, 
  createMusic, 
  updateMusic, 
  deleteMusic,
  getMusicStats
} = require('../../models/music.model');
const logger = require('../../lib/logger');

const router = express.Router();
const log = logger.child({ module: 'music-routes' });

// Protect all music routes with authentication
router.use(requireAuth);

// Configure multer for music file uploads
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../../storage/music/library');
    await fs.mkdir(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 50);
    cb(null, `${baseName}-${uniqueSuffix}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['.mp3', '.wav', '.ogg', '.m4a', '.aac'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only audio files are allowed.'));
    }
  }
});

/**
 * Extract audio duration using ffprobe
 */
async function getAudioDuration(filePath) {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ]);

    let output = '';
    ffprobe.stdout.on('data', (data) => {
      output += data.toString();
    });

    ffprobe.on('close', (code) => {
      if (code !== 0) {
        reject(new Error('ffprobe failed'));
      } else {
        const duration = parseFloat(output.trim());
        resolve(isNaN(duration) ? 0 : duration);
      }
    });
  });
}

/**
 * GET /api/music
 * List all music tracks
 */
router.get('/', async (req, res) => {
  try {
    const music = await getAllMusic(req.userId);  // Pass userId
    res.json({ success: true, music });
  } catch (err) {
    log.error({ err }, 'Failed to get music');
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/music/stats
 * Get music library statistics
 */
router.get('/stats', async (req, res) => {
  try {
    const stats = await getMusicStats(req.userId);
    res.json({ success: true, stats });
  } catch (err) {
    log.error({ err }, 'Failed to get music stats');
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/music/:id
 * Get single music track
 */
router.get('/:id', async (req, res) => {
  try {
    const music = await getMusicById(req.params.id, req.userId);  // Pass userId
    if (!music) {
      return res.status(404).json({ success: false, error: 'Music not found' });
    }
    res.json({ success: true, music });
  } catch (err) {
    log.error({ err }, 'Failed to get music by ID');
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/music
 * Upload and create new music track
 */
router.post('/', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }

    const { name, mood, energyLevel, tempoBpm, genre, isLoopFriendly, tags, licenseType, attribution } = req.body;

    // Extract duration from audio file
    const durationSeconds = await getAudioDuration(req.file.path);

    // Create relative path for storage
    const relativePath = `/storage/music/library/${req.file.filename}`;

    // Parse tags if provided as JSON string
    let parsedTags = [];
    if (tags) {
      try {
        parsedTags = JSON.parse(tags);
      } catch (e) {
        parsedTags = tags.split(',').map(t => t.trim());
      }
    }

    const music = await createMusic({
      userId: req.userId,  // Pass userId
      name: name || req.file.originalname,
      filePath: relativePath,
      durationSeconds,
      mood: mood || 'neutral',
      energyLevel: energyLevel || 'medium',
      tempoBpm: tempoBpm ? parseInt(tempoBpm) : null,
      genre: genre || 'cinematic',
      isLoopFriendly: isLoopFriendly === 'true' || isLoopFriendly === true,
      tags: parsedTags,
      licenseType: licenseType || 'royalty-free',
      attribution: attribution || null,
    });

    log.info({ musicId: music.id, name: music.name }, 'Music uploaded');
    res.json({ success: true, music });

  } catch (err) {
    log.error({ err }, 'Failed to upload music');
    
    // Clean up uploaded file if database insert fails
    if (req.file && req.file.path) {
      await fs.unlink(req.file.path).catch(() => {});
    }
    
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * PUT /api/music/:id
 * Update music track metadata
 */
router.put('/:id', async (req, res) => {
  try {
    const { name, mood, energyLevel, tempoBpm, genre, isLoopFriendly, tags, licenseType, attribution } = req.body;

    // Parse tags if provided as JSON string
    let parsedTags = tags;
    if (typeof tags === 'string') {
      try {
        parsedTags = JSON.parse(tags);
      } catch (e) {
        parsedTags = tags.split(',').map(t => t.trim());
      }
    }

    const music = await updateMusic(req.params.id, req.userId, {
      name,
      mood,
      energyLevel,
      tempoBpm: tempoBpm ? parseInt(tempoBpm) : null,
      genre,
      isLoopFriendly: isLoopFriendly === 'true' || isLoopFriendly === true,
      tags: parsedTags || [],
      licenseType,
      attribution,
    });

    if (!music) {
      return res.status(404).json({ success: false, error: 'Music not found' });
    }

    log.info({ musicId: music.id }, 'Music updated');
    res.json({ success: true, music });

  } catch (err) {
    log.error({ err }, 'Failed to update music');
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/music/:id
 * Soft delete music track
 */
router.delete('/:id', async (req, res) => {
  try {
    const music = await getMusicById(req.params.id, req.userId);  // Pass userId
    if (!music) {
      return res.status(404).json({ success: false, error: 'Music not found' });
    }

    await deleteMusic(req.params.id);

    // Optionally delete file from disk
    if (req.query.deleteFile === 'true') {
      const fullPath = path.join(__dirname, '../../..', music.filePath);
      await fs.unlink(fullPath).catch(err => {
        log.warn({ err, filePath: music.filePath }, 'Failed to delete music file');
      });
    }

    log.info({ musicId: req.params.id }, 'Music deleted');
    res.json({ success: true });

  } catch (err) {
    log.error({ err }, 'Failed to delete music');
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
