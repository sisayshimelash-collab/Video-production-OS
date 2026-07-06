"use strict";

/**
 * Music Library Seed Script
 * 
 * Seeds the music_library table with example tracks.
 * In production, users will upload their own music files.
 * 
 * Usage: node src/db/seed-music.js
 */

const { pool } = require('./connection');
const logger = require('../lib/logger');

const EXAMPLE_MUSIC = [
  {
    name: "Epic Cinematic Journey",
    file_path: "/storage/music/library/cinematic/epic-cinematic-journey.mp3",
    duration_seconds: 180.00,
    mood: "epic",
    energy_level: "very_high",
    tempo_bpm: 140,
    genre: "cinematic",
    is_loop_friendly: true,
    tags: JSON.stringify(["dramatic", "heroic", "building", "orchestral"]),
    license_type: "royalty-free",
    attribution: null,
  },
  {
    name: "Calm Ambient Atmosphere",
    file_path: "/storage/music/library/ambient/calm-ambient-atmosphere.mp3",
    duration_seconds: 240.00,
    mood: "calm",
    energy_level: "low",
    tempo_bpm: 60,
    genre: "ambient",
    is_loop_friendly: true,
    tags: JSON.stringify(["peaceful", "relaxing", "meditation", "sleep"]),
    license_type: "royalty-free",
    attribution: null,
  },
  {
    name: "Corporate Upbeat Motivation",
    file_path: "/storage/music/library/corporate/corporate-upbeat-motivation.mp3",
    duration_seconds: 150.00,
    mood: "inspiring",
    energy_level: "high",
    tempo_bpm: 120,
    genre: "corporate",
    is_loop_friendly: true,
    tags: JSON.stringify(["motivational", "business", "success", "uplifting"]),
    license_type: "royalty-free",
    attribution: null,
  },
  {
    name: "Tense Thriller Suspense",
    file_path: "/storage/music/library/cinematic/tense-thriller-suspense.mp3",
    duration_seconds: 120.00,
    mood: "tense",
    energy_level: "high",
    tempo_bpm: 100,
    genre: "cinematic",
    is_loop_friendly: false,
    tags: JSON.stringify(["suspense", "thriller", "dark", "mysterious"]),
    license_type: "royalty-free",
    attribution: null,
  },
  {
    name: "Energetic Sports Action",
    file_path: "/storage/music/library/electronic/energetic-sports-action.mp3",
    duration_seconds: 160.00,
    mood: "energetic",
    energy_level: "very_high",
    tempo_bpm: 160,
    genre: "electronic",
    is_loop_friendly: true,
    tags: JSON.stringify(["sports", "action", "fast", "adrenaline"]),
    license_type: "royalty-free",
    attribution: null,
  },
  {
    name: "Uplifting Inspirational Rise",
    file_path: "/storage/music/library/orchestral/uplifting-inspirational-rise.mp3",
    duration_seconds: 200.00,
    mood: "uplifting",
    energy_level: "medium",
    tempo_bpm: 90,
    genre: "orchestral",
    is_loop_friendly: false,
    tags: JSON.stringify(["inspiring", "hope", "triumph", "emotional"]),
    license_type: "royalty-free",
    attribution: null,
  },
];

async function seedMusic() {
  const log = logger.child({ script: 'seed-music' });
  
  try {
    log.info("Starting music library seed...");
    
    // Check if music already exists
    const [existing] = await pool.query('SELECT COUNT(*) as count FROM music_library');
    
    if (existing[0].count > 0) {
      log.info({ existingCount: existing[0].count }, "Music library already seeded - skipping");
      process.exit(0);
    }
    
    // Insert example music tracks
    for (const music of EXAMPLE_MUSIC) {
      const [result] = await pool.query(
        `INSERT INTO music_library 
        (name, file_path, duration_seconds, mood, energy_level, tempo_bpm, genre, is_loop_friendly, tags, license_type, attribution)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          music.name,
          music.file_path,
          music.duration_seconds,
          music.mood,
          music.energy_level,
          music.tempo_bpm,
          music.genre,
          music.is_loop_friendly,
          music.tags,
          music.license_type,
          music.attribution,
        ]
      );
      
      log.info({ musicId: result.insertId, name: music.name }, "Music track seeded");
    }
    
    log.info({ count: EXAMPLE_MUSIC.length }, "Music library seeded successfully ✅");
    
    // Seed some scene music mappings for narrative intelligence
    const mappings = [
      { phase: 'introduction', intensity: 'low', musicId: 2 },      // Calm for intro
      { phase: 'introduction', intensity: 'medium', musicId: 3 },   // Corporate for intro
      { phase: 'rising_action', intensity: 'medium', musicId: 3 },  // Inspiring
      { phase: 'rising_action', intensity: 'high', musicId: 4 },    // Tense
      { phase: 'climax', intensity: 'high', musicId: 1 },           // Epic
      { phase: 'climax', intensity: 'very_high', musicId: 5 },      // Energetic
      { phase: 'falling_action', intensity: 'medium', musicId: 6 }, // Uplifting
      { phase: 'resolution', intensity: 'low', musicId: 2 },        // Calm
    ];
    
    for (const mapping of mappings) {
      await pool.query(
        `INSERT INTO scene_music_mapping (narrative_phase, emotional_intensity, recommended_music_id, priority)
        VALUES (?, ?, ?, 1)`,
        [mapping.phase, mapping.intensity, mapping.musicId]
      );
    }
    
    log.info({ count: mappings.length }, "Scene music mappings seeded successfully ✅");
    
    process.exit(0);
  } catch (err) {
    log.error({ err }, "Music seed failed");
    process.exit(1);
  }
}

seedMusic();
