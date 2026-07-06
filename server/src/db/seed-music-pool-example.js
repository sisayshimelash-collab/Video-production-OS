/**
 * Example Music Pool Seed
 * Demonstrates mood-based multi-music configuration for a niche
 * 
 * Run manually: node src/db/seed-music-pool-example.js
 */

require('dotenv').config();
const { pool } = require('./connection');

async function seedMusicPoolExample() {
  try {
    console.log('🎵 Seeding example music pool configuration...\n');

    // Get a niche and available music tracks
    const [niches] = await pool.query('SELECT id, name FROM niches LIMIT 1');
    
    if (niches.length === 0) {
      console.log('⚠️  No niches found. Create a niche first.');
      return;
    }

    const nicheId = niches[0].id;
    const nicheName = niches[0].name;

    console.log(`📝 Adding music pool to niche: "${nicheName}" (ID: ${nicheId})\n`);

    // Get available music tracks
    const [musicTracks] = await pool.query('SELECT id, name, mood, energy_level FROM music_library WHERE is_active = TRUE');
    
    if (musicTracks.length === 0) {
      console.log('⚠️  No music tracks found. Upload music first.');
      return;
    }

    console.log(`Found ${musicTracks.length} music tracks available\n`);

    // Clear existing music pool for this niche (for idempotency)
    await pool.query('DELETE FROM niche_music_pool WHERE niche_id = ?', [nicheId]);

    // Add multiple tracks with different priorities
    // Strategy: Use different moods for different emotional tones
    
    const tracksToAdd = [];
    const moodGroups = {
      'epic': [],
      'calm': [],
      'inspiring': [],
      'tense': [],
      'uplifting': [],
      'dark': [],
      'mysterious': [],
      'energetic': []
    };

    // Group tracks by mood
    musicTracks.forEach(track => {
      if (moodGroups[track.mood]) {
        moodGroups[track.mood].push(track);
      }
    });

    // Add at least one track from each available mood (if available)
    let addedCount = 0;
    let hasDefault = false;

    for (const [mood, tracks] of Object.entries(moodGroups)) {
      if (tracks.length > 0) {
        const track = tracks[0];
        const isDefault = !hasDefault && mood === 'calm'; // Make first calm track the default
        
        await pool.query(
          `INSERT INTO niche_music_pool 
          (niche_id, music_id, selection_priority, is_default, volume_override, fade_in_override, fade_out_override)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [nicheId, track.id, 10 - addedCount, isDefault, 0.20, 2.0, 3.0]
        );
        
        console.log(`  ✅ Added: "${track.name}" (${mood}/${track.energy_level})${isDefault ? ' [DEFAULT]' : ''}`);
        addedCount++;
        if (isDefault) hasDefault = true;
        
        // Add second track from same mood if available (for variety)
        if (tracks.length > 1 && addedCount < 10) {
          const track2 = tracks[1];
          await pool.query(
            `INSERT INTO niche_music_pool 
            (niche_id, music_id, selection_priority, is_default, volume_override, fade_in_override, fade_out_override)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [nicheId, track2.id, 10 - addedCount, false, 0.20, 2.0, 3.0]
          );
          console.log(`  ✅ Added: "${track2.name}" (${mood}/${track2.energy_level})`);
          addedCount++;
        }
      }
    }

    // If we didn't get a default, mark the first track as default
    if (!hasDefault && addedCount > 0) {
      await pool.query(
        `UPDATE niche_music_pool SET is_default = TRUE WHERE niche_id = ? ORDER BY selection_priority DESC LIMIT 1`,
        [nicheId]
      );
      console.log(`\n  ℹ️  Marked highest priority track as default`);
    }

    console.log(`\n🎉 Music pool seeded successfully! Added ${addedCount} tracks\n`);
    
    // Show usage example
    console.log('📖 How it works:');
    console.log('---');
    console.log('1. System analyzes video\'s emotional tone from script');
    console.log('2. Calculates mood (epic, calm, inspiring, etc.) and energy (low, medium, high)');
    console.log('3. Selects best matching music from this pool');
    console.log('4. Falls back to default if no perfect match');
    console.log('5. Tracks usage to ensure variety over time');
    console.log('---\n');
    
    console.log('📊 Example emotional mappings:');
    console.log('  - Triumph/Victory → epic + high energy');
    console.log('  - Reflection/Calm → calm + low energy');
    console.log('  - Challenge/Struggle → tense + high energy');
    console.log('  - Innovation/Discovery → inspiring + medium energy');
    console.log('---\n');

  } catch (error) {
    console.error('❌ Error seeding music pool:', error);
  } finally {
    await pool.end();
  }
}

seedMusicPoolExample();
