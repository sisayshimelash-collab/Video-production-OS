'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { nanoid } = require('nanoid');
const config = require('../../config');
const logger = require('../../lib/logger');
const { requireAuth } = require('../middleware/auth.middleware');
const { ValidationError } = require('../../lib/errors');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    // Store in temporary upload directory
    // userId will be available after auth middleware runs
    const userId = req.userId || 'temp';
    const uploadDir = path.join(config.storage.root, 'custom-uploads', userId.toString());
    
    // Create directory if it doesn't exist
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    // Generate unique filename: timestamp-random-original
    const uniqueName = `${Date.now()}-${nanoid(8)}-${file.originalname}`;
    cb(null, uniqueName);
  }
});

// File filter - only allow images and videos
const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    // Images
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/gif',
    'image/webp',
    // Videos
    'video/mp4',
    'video/quicktime',
    'video/x-msvideo',
    'video/x-matroska',
    'video/webm'
  ];
  
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new ValidationError(`File type not allowed: ${file.mimetype}. Allowed: images (jpg, png, gif, webp) and videos (mp4, mov, avi, mkv, webm)`), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 500 * 1024 * 1024, // 500MB max file size
  }
});

/**
 * POST /api/custom-scenes/upload
 * Upload a single image or video file for a custom scene
 * 
 * Body: multipart/form-data with 'file' field
 * Returns: { filePath, fileName, fileType, fileSize }
 */
router.post('/upload', requireAuth, (req, res, next) => {
  // Debug logging
  console.log('Upload request received');
  console.log('Content-Type:', req.headers['content-type']);
  console.log('Body:', req.body);
  
  // Auth runs first, then multer processes the upload
  upload.single('file')(req, res, (err) => {
    if (err) {
      console.error('Multer error:', err);
      return next(err);
    }
    console.log('File received by multer:', req.file);
    next();
  });
}, async (req, res, next) => {
  try {
    if (!req.file) {
      throw new ValidationError('No file uploaded');
    }
    
    const file = req.file;
    
    // Determine file type (image or video)
    const fileType = file.mimetype.startsWith('image/') ? 'image' : 'video';
    
    // Get relative path from storage root
    const relativePath = path.relative(config.storage.root, file.path);
    
    logger.info({
      userId: req.userId,
      fileName: file.originalname,
      fileType,
      fileSize: file.size,
      path: relativePath
    }, 'Custom scene file uploaded');
    
    res.json({
      success: true,
      filePath: relativePath,
      fileName: file.originalname,
      fileType,
      fileSize: file.size
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/custom-scenes/validate
 * Validate custom scenes data before job creation
 * 
 * Body: { scenes: [{ text, filePath, fileType }] }
 * Returns: { valid: boolean, errors: [] }
 */
router.post('/validate', requireAuth, async (req, res, next) => {
  try {
    const { scenes } = req.body;
    
    if (!scenes || !Array.isArray(scenes)) {
      throw new ValidationError('Scenes must be an array');
    }
    
    if (scenes.length === 0) {
      throw new ValidationError('At least one scene is required');
    }
    
    if (scenes.length > 50) {
      throw new ValidationError('Maximum 50 scenes allowed');
    }
    
    const errors = [];
    
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      
      // Validate text
      if (!scene.text || typeof scene.text !== 'string') {
        errors.push(`Scene ${i + 1}: Text is required`);
      } else if (scene.text.trim().length < 5) {
        errors.push(`Scene ${i + 1}: Text must be at least 5 characters`);
      } else if (scene.text.length > 2000) {
        errors.push(`Scene ${i + 1}: Text exceeds 2000 characters`);
      }
      
      // Validate file
      if (!scene.filePath || typeof scene.filePath !== 'string') {
        errors.push(`Scene ${i + 1}: File is required`);
      } else {
        // Check if file exists
        const fullPath = path.join(config.storage.root, scene.filePath);
        if (!fs.existsSync(fullPath)) {
          errors.push(`Scene ${i + 1}: Uploaded file not found`);
        }
      }
      
      // Validate file type
      if (!scene.fileType || !['image', 'video'].includes(scene.fileType)) {
        errors.push(`Scene ${i + 1}: Invalid file type`);
      }
    }
    
    res.json({
      valid: errors.length === 0,
      errors
    });
    
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/custom-scenes/preview
 * Stream a preview of an uploaded file for the video editor
 * 
 * Query: ?path=custom-uploads/1/filename.mp4
 * Returns: Video/image file stream
 */
router.get('/preview', requireAuth, async (req, res, next) => {
  try {
    const { path: filePath } = req.query;
    
    if (!filePath) {
      throw new ValidationError('File path is required');
    }
    
    // Security: Ensure path is within custom-uploads and belongs to user
    const userId = req.userId.toString();
    const expectedPrefix = `custom-uploads/${userId}/`;
    
    if (!filePath.startsWith(expectedPrefix)) {
      throw new ValidationError('Access denied: Invalid file path');
    }
    
    const fullPath = path.join(config.storage.root, filePath);
    
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const stat = fs.statSync(fullPath);
    const fileSize = stat.size;
    const range = req.headers.range;
    
    // Determine content type
    const ext = path.extname(fullPath).toLowerCase();
    const contentTypes = {
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
      '.avi': 'video/x-msvideo',
      '.mkv': 'video/x-matroska',
      '.webm': 'video/webm',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp'
    };
    
    const contentType = contentTypes[ext] || 'application/octet-stream';
    
    if (range) {
      // Support range requests for video seeking
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;
      
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
      });
      
      fs.createReadStream(fullPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': contentType,
      });
      
      fs.createReadStream(fullPath).pipe(res);
    }
    
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/custom-scenes/cleanup
 * Clean up old temporary uploaded files (called automatically by cron or manually)
 * Deletes files older than 24 hours in custom-uploads directory
 */
router.delete('/cleanup', requireAuth, async (req, res, next) => {
  try {
    const uploadDir = path.join(config.storage.root, 'custom-uploads', req.userId.toString());
    
    if (!fs.existsSync(uploadDir)) {
      return res.json({ deletedCount: 0, message: 'No files to clean up' });
    }
    
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    let deletedCount = 0;
    
    const files = fs.readdirSync(uploadDir);
    
    for (const file of files) {
      const filePath = path.join(uploadDir, file);
      const stats = fs.statSync(filePath);
      const age = now - stats.mtimeMs;
      
      if (age > maxAge) {
        fs.unlinkSync(filePath);
        deletedCount++;
      }
    }
    
    logger.info({ userId: req.userId, deletedCount }, 'Custom upload cleanup completed');
    
    res.json({
      deletedCount,
      message: `Cleaned up ${deletedCount} old file(s)`
    });
    
  } catch (err) {
    next(err);
  }
});

module.exports = router;
