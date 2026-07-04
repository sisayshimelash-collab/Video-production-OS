'use strict';

const express = require('express');
const cors = require('cors');
const requestLogger = require('./api/middleware/requestLogger');
const errorHandler = require('./api/middleware/errorHandler');
const jobsRoutes = require('./api/routes/jobs.routes');
const videosRoutes = require('./api/routes/videos.routes');
const assetsRoutes = require('./api/routes/assets.routes');
const nichesRoutes = require('./api/routes/niches.routes');
const voicesRoutes = require('./api/routes/voices.routes');
const pillarsRoutes = require('./api/routes/pillars.routes');
const contentRoutes = require('./api/routes/content.routes');

const app = express();

// --- Middleware ---

// CORS: Allow requests from the Vite dev server
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:3000'],
  methods: ['GET', 'POST', 'DELETE'],
}));

// Parse JSON request bodies
app.use(express.json({ limit: '1mb' }));

// Log every request
app.use(requestLogger);

// --- Routes ---

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/jobs', jobsRoutes);
app.use('/api/videos', videosRoutes);
app.use('/api/assets', assetsRoutes);
app.use('/api/niches', nichesRoutes);
app.use('/api/voices', voicesRoutes);
app.use('/api/pillars', pillarsRoutes);
app.use('/api/content', contentRoutes);

// 404 handler — must be after all routes
app.use((req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.path}` },
  });
});

// Global error handler — must be last, with 4 arguments
app.use(errorHandler);

module.exports = app;
