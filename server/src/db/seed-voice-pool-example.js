/**
 * Example Voice Pool Seed
 * Demonstrates how to set up multi-voice configuration for a niche
 * 
 * Run manually: node src/db/seed-voice-pool-example.js
 */

require('dotenv').config();
const { pool } = require('./connection');

async function seedVoicePoolExample() {
  try {
    console.log('🎤 Seeding example voice pool configuration...\n');

    // Example: Get a niche ID to add voices to
    const [niches] = await pool.query('SELECT id, name FROM niches LIMIT 1');
    
    if (niches.length === 0) {
      console.log('⚠️  No niches found. Create a niche first.');
      return;
    }

    const nicheId = niches[0].id;
    const nicheName = niches[0].name;

    console.log(`📝 Adding voice pool to niche: "${nicheName}" (ID: ${nicheId})\n`);

    // Clear existing voice pool for this niche (for idempotency)
    await pool.query('DELETE FROM niche_voice_pool WHERE niche_id = ?', [nicheId]);

    // Add multiple voices with different roles
    const voices = [
      {
        nicheId,
        provider: 'edge-tts',
        identifier: 'en-US-GuyNeural',  // Deep male voice
        displayName: 'Guy - Narrator',
        role: 'narrator',
        priority: 1,
        characteristics: JSON.stringify({ tone: 'calm', energy: 'medium', gender: 'male' })
      },
      {
        nicheId,
        provider: 'edge-tts',
        identifier: 'en-US-JennyNeural',  // Professional female voice
        displayName: 'Jenny - Expert',
        role: 'expert',
        priority: 1,
        characteristics: JSON.stringify({ tone: 'professional', energy: 'high', gender: 'female' })
      },
      {
        nicheId,
        provider: 'edge-tts',
        identifier: 'en-US-AriaNeural',  // Friendly female voice
        displayName: 'Aria - Host',
        role: 'host',
        priority: 1,
        characteristics: JSON.stringify({ tone: 'friendly', energy: 'high', gender: 'female' })
      },
      {
        nicheId,
        provider: 'edge-tts',
        identifier: 'en-US-DavisNeural',  // Energetic male voice
        displayName: 'Davis - Questioner',
        role: 'questioner',
        priority: 1,
        characteristics: JSON.stringify({ tone: 'curious', energy: 'high', gender: 'male' })
      }
    ];

    for (const voice of voices) {
      await pool.query(
        `INSERT INTO niche_voice_pool 
        (niche_id, voice_provider, voice_identifier, voice_display_name, voice_role, role_priority, voice_characteristics)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          voice.nicheId,
          voice.provider,
          voice.identifier,
          voice.displayName,
          voice.role,
          voice.priority,
          voice.characteristics
        ]
      );
      console.log(`  ✅ Added: ${voice.displayName} (${voice.role})`);
    }

    console.log('\n🎉 Voice pool seeded successfully!\n');
    console.log('📖 Example script format:');
    console.log('---');
    console.log('[NARRATOR] Welcome to our video about AI.');
    console.log('[EXPERT] Artificial intelligence is transforming industries.');
    console.log('[NARRATOR] But what exactly is AI?');
    console.log('[EXPERT] At its core, AI learns from data.');
    console.log('---\n');

  } catch (error) {
    console.error('❌ Error seeding voice pool:', error);
  } finally {
    await pool.end();
  }
}

seedVoicePoolExample();
