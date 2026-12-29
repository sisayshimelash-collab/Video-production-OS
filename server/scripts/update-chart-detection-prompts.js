'use strict';

require('dotenv').config();
const { pool } = require('../src/db/connection');
const { 
  DECISION_PRINCIPLES_PROMPT, 
  DEEP_WIRING_PROMPT 
} = require('../src/services/parser/niche-prompts/data-driven-niches.prompt');

/**
 * Migration Script: Add Chart Detection Prompts to Data-Driven Niches
 * 
 * This script:
 * 1. Deactivates old Decision Principles prompt (ID 21)
 * 2. Creates new chart detection prompt for Decision Principles and activates it
 * 3. Creates Deep Wiring niche (if not exists)
 * 4. Adds chart detection prompt to Deep Wiring
 */

async function migrate() {
  const connection = await pool.getConnection();
  
  try {
    await connection.beginTransaction();

    // ═══════════════════════════════════════════════════════════
    // STEP 1: Decision Principles - Deactivate old prompt
    // ═══════════════════════════════════════════════════════════
    console.log('📝 Step 1: Deactivating old Decision Principles prompt...');
    
    await connection.query(
      'UPDATE niche_prompts SET is_active = FALSE WHERE niche_id = 12',
      []
    );
    
    console.log('   ✅ Old prompt deactivated');

    // ═══════════════════════════════════════════════════════════
    // STEP 2: Decision Principles - Add new chart detection prompt
    // ═══════════════════════════════════════════════════════════
    console.log('📝 Step 2: Adding chart detection prompt to Decision Principles...');
    
    const [result1] = await connection.query(
      'INSERT INTO niche_prompts (niche_id, version, prompt_text, is_active, created_by, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [
        12,                                    // niche_id (Decision Principles)
        'v2.0-with-charts',                    // version
        DECISION_PRINCIPLES_PROMPT,            // prompt_text
        true,                                  // is_active
        'system',                              // created_by
        'Chart detection enabled - STEP 0 data/chart detection before keyword generation'
      ]
    );
    
    console.log(`   ✅ New chart detection prompt added (ID: ${result1.insertId})`);

    // ═══════════════════════════════════════════════════════════
    // STEP 3: Create Deep Wiring niche (if not exists)
    // ═══════════════════════════════════════════════════════════
    console.log('📝 Step 3: Checking if Deep Wiring niche exists...');
    
    const [deepWiringCheck] = await connection.query(
      'SELECT id FROM niches WHERE name = ?',
      ['Deep Wiring']
    );
    
    let deepWiringId;
    if (deepWiringCheck.length === 0) {
      console.log('   ℹ️  Deep Wiring niche not found - creating it...');
      
      const [deepWiringResult] = await connection.query(
        `INSERT INTO niches 
         (user_id, name, description, icon, voice_provider, voice_name, voice_reference_id, 
          default_music_id, music_volume, music_fade_in_seconds, music_fade_out_seconds,
          visual_mode, character_description, character_model, character_seed,
          character_style, character_negative_prompt, consistency_strength, is_active) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          1,                              // user_id (system)
          'Deep Wiring',                  // name
          'Neuroscience and brain-focused content with data-driven insights',  // description
          '🧠',                           // icon
          'edge-tts',                     // voice_provider
          'en-US-BrianNeural',            // voice_name (professional, measured tone for neuroscience)
          null,                           // voice_reference_id
          null,                           // default_music_id
          0.7,                            // music_volume
          2,                              // music_fade_in_seconds
          3,                              // music_fade_out_seconds
          'stock',                        // visual_mode
          null,                           // character_description
          'flux',                         // character_model
          null,                           // character_seed
          null,                           // character_style
          null,                           // character_negative_prompt
          'high',                         // consistency_strength
          1                               // is_active
        ]
      );
      
      deepWiringId = deepWiringResult.insertId;
      console.log(`   ✅ Deep Wiring niche created (ID: ${deepWiringId})`);
    } else {
      deepWiringId = deepWiringCheck[0].id;
      console.log(`   ✅ Deep Wiring niche exists (ID: ${deepWiringId})`);
      
      // Deactivate any existing prompts for this niche
      await connection.query(
        'UPDATE niche_prompts SET is_active = FALSE WHERE niche_id = ?',
        [deepWiringId]
      );
    }

    // ═══════════════════════════════════════════════════════════
    // STEP 4: Add chart detection prompt to Deep Wiring
    // ═══════════════════════════════════════════════════════════
    console.log('📝 Step 4: Adding chart detection prompt to Deep Wiring...');
    
    const [result2] = await connection.query(
      'INSERT INTO niche_prompts (niche_id, version, prompt_text, is_active, created_by, notes) VALUES (?, ?, ?, ?, ?, ?)',
      [
        deepWiringId,                          // niche_id (Deep Wiring)
        'v1.0-with-charts',                    // version
        DEEP_WIRING_PROMPT,                    // prompt_text
        true,                                  // is_active
        'system',                              // created_by
        'Chart detection enabled - STEP 0 data/chart detection before keyword generation'
      ]
    );
    
    console.log(`   ✅ Chart detection prompt added to Deep Wiring (ID: ${result2.insertId})`);

    // ═══════════════════════════════════════════════════════════
    // COMMIT
    // ═══════════════════════════════════════════════════════════
    await connection.commit();
    
    console.log('\n✅ MIGRATION COMPLETE');
    console.log(`   • Decision Principles (ID: 12) → Chart detection enabled`);
    console.log(`   • Deep Wiring (ID: ${deepWiringId}) → Chart detection enabled`);
    console.log('\n💡 Next: Generate a new video using Decision Principles or Deep Wiring niche');
    console.log('   with script containing statistics (e.g., "Bitcoin surpassed $69,000")');
    console.log('   Charts should now be generated instead of stock images!\n');

  } catch (error) {
    await connection.rollback();
    console.error('\n❌ MIGRATION FAILED');
    console.error(error.message);
    process.exit(1);
  } finally {
    connection.release();
    await pool.end();
  }
}

// Run migration
migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
