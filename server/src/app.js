'use strict';

const express = require('express');
const cors = require('cors');
const path = require('path');
const requestLogger = require('./api/middleware/requestLogger');
const errorHandler = require('./api/middleware/errorHandler');
const jobsRoutes = require('./api/routes/jobs.routes');
const videosRoutes = require('./api/routes/videos.routes');
const assetsRoutes = require('./api/routes/assets.routes');
const nichesRoutes = require('./api/routes/niches.routes');
const voicesRoutes = require('./api/routes/voices.routes');
const pillarsRoutes = require('./api/routes/pillars.routes');
const contentRoutes = require('./api/routes/content.routes');
const musicRoutes = require('./api/routes/music.routes');
const voicePoolRoutes = require('./api/routes/voice-pool.routes');
const musicPoolRoutes = require('./api/routes/music-pool.routes');
const authRoutes = require('./api/routes/auth.routes');
const customScenesRoutes = require('./api/routes/custom-scenes.routes');
const scriptsRoutes = require('./api/routes/scripts.routes');
const batchesRoutes = require('./api/routes/batches.routes');

const app = express();

// --- Middleware ---

// CORS: Allow requests from the Vite dev server
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:5174'],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
}));

// Parse JSON request bodies
app.use(express.json({ limit: '1mb' }));

// Debug middleware to log all POST requests to /api/niches
app.use('/api/niches', (req, res, next) => {
  if (req.method === 'POST') {
    console.log('📍 POST /api/niches received');
    console.log('  Body:', JSON.stringify(req.body, null, 2));
    console.log('  Content-Type:', req.get('Content-Type'));
  }
  next();
});

// Generated files: authenticated, ownership-checked, or a short-lived signed link (see storage.routes.js)
app.use('/api/storage', require('./api/routes/storage.routes'));

// Log every request
app.use(requestLogger);

// --- Routes ---

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Readiness: database + the dependency checks from startup. 503 when a render dependency or the DB is down.
app.get('/health/ready', async (req, res) => {
  let database = { ok: true };
  try { await require('./db/connection').testConnection(); } catch (err) { database = { ok: false, message: err.message }; }
  const pre = req.app.locals.preflight || { checks: [], ok: true };
  const ok = database.ok && pre.ok;
  res.status(ok ? 200 : 503).json({
    status: ok ? 'ready' : 'degraded',
    database,
    checks: pre.checks.map((c) => ({ name: c.name, ok: c.ok, message: c.message, ...(c.ok ? {} : { fix: c.fix }) })),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/videos', videosRoutes);
app.use('/api/assets', assetsRoutes);
app.use('/api/niches', nichesRoutes);
app.use('/api/voices', voicesRoutes);
app.use('/api/pillars', pillarsRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/music', musicRoutes);
app.use('/api/voice-pool', voicePoolRoutes);
app.use('/api/music-pool', musicPoolRoutes);
app.use('/api/custom-scenes', customScenesRoutes);
app.use('/api/scripts', scriptsRoutes);
app.use('/api/batches', batchesRoutes);

// 404 handler — must be after all routes
app.use((req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.path}` },
  });
});

// Global error handler — must be last, with 4 arguments
app.use(errorHandler);

module.exports = app;
