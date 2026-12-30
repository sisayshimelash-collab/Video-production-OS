#!/usr/bin/env node
'use strict';

/**
 * Quick script to check what videos are in the database
 * Run with: node check-videos-db.js
 */

const { pool } = require('../src/db/connection');

async function checkVideos() {
  try {
    console.log('📊 Checking videos in database...\n');
    
    const [videos] = await pool.query(
      `SELECT 
        id,
        job_id,
        user_id,
        title,
        video_mode,
        niche_id,
        file_size,
        created_at
      FROM videos 
      ORDER BY created_at DESC
      LIMIT 20`
    );
    
    if (videos.length === 0) {
      console.log('❌ No videos found in database');
      process.exit(0);
    }
    
    console.log(`✅ Found ${videos.length} video(s):\n`);
    
    videos.forEach((video, index) => {
      console.log(`${index + 1}. ${video.title}`);
      console.log(`   Job ID: ${video.job_id}`);
      console.log(`   User ID: ${video.user_id}`);
      console.log(`   Video Mode: ${video.video_mode || 'N/A'}`);
      console.log(`   Niche ID: ${video.niche_id === null ? 'null (custom)' : video.niche_id}`);
      console.log(`   File Size: ${(video.file_size / 1024 / 1024).toFixed(2)} MB`);
      console.log(`   Created: ${video.created_at}`);
      console.log('');
    });
    
    // Group by video_mode
    const byMode = videos.reduce((acc, v) => {
      const mode = v.video_mode || 'unknown';
      acc[mode] = (acc[mode] || 0) + 1;
      return acc;
    }, {});
    
    console.log('📈 Videos by mode:');
    Object.entries(byMode).forEach(([mode, count]) => {
      console.log(`   ${mode}: ${count}`);
    });
    
    // Group by niche
    const customCount = videos.filter(v => v.niche_id === null).length;
    const nicheCount = videos.length - customCount;
    console.log('\n📁 Videos by category:');
    console.log(`   With niche: ${nicheCount}`);
    console.log(`   Custom (no niche): ${customCount}`);
    
    await pool.end();
    process.exit(0);
    
  } catch (err) {
    console.error('❌ Error:', err.message);
    console.error(err);
    process.exit(1);
  }
}

checkVideos();
