#!/usr/bin/env node

/**
 * Debug Entity Detection - Test if Gemini API is being called correctly
 */

const fs = require('fs');
const path = require('path');

// Set up environment
require('dotenv').config();

// Simple logger
const log = {
  info: (data, msg) => console.log(`[INFO] ${msg}`, data),
  warn: (data, msg) => console.log(`[WARN] ${msg}`, data),
  error: (data, msg) => console.log(`[ERROR] ${msg}`, data),
  debug: (data, msg) => console.log(`[DEBUG] ${msg}`, data),
};

async function testEntityDetection() {
  console.log('\n=== ENTITY DETECTION DEBUG ===\n');

  // Import the service
  const { batchDetectEntities } = require('./src/services/entity/entity-detector.service.js');

  // Simple test scenes
  const testScenes = [
    {
      index: 0,
      text: 'Lionel Messi moved to Barcelona at age 13, joining the famous La Masia academy.',
      visualPrompt: 'young lionel messi barcelona academy training',
    },
    {
      index: 1,
      text: 'Under Pep Guardiola, Barcelona dominated European football and won the Champions League multiple times.',
      visualPrompt: 'barcelona fc champions league trophy pep guardiola',
    },
    {
      index: 2,
      text: 'In 2022, Messi captained Argentina to victory in the FIFA World Cup in Qatar.',
      visualPrompt: 'argentina fifa world cup qatar 2022 messi',
    },
  ];

  const testScript = 'Documentary about Lionel Messi and Barcelona FC';

  try {
    console.log('Calling batchDetectEntities...\n');
    const result = await batchDetectEntities(testScenes, testScript, log);

    console.log('\n=== RESULTS ===\n');
    result.forEach((scene, i) => {
      console.log(`Scene ${i}:`);
      console.log(`  Text: ${scene.text.substring(0, 60)}...`);
      console.log(`  Entities detected: ${scene.entityDetection?.entities?.length || 0}`);
      if (scene.entityDetection?.entities?.length > 0) {
        scene.entityDetection.entities.forEach(e => {
          console.log(`    - ${e.name} (${e.type}, confidence: ${e.confidence})`);
        });
      }
      console.log();
    });

    // Check if any entities were detected
    const totalEntities = result.reduce((sum, scene) => {
      return sum + (scene.entityDetection?.entities?.length || 0);
    }, 0);

    console.log(`\nTOTAL ENTITIES DETECTED: ${totalEntities}`);

    if (totalEntities === 0) {
      console.log('\n⚠️ NO ENTITIES DETECTED - This is the problem!');
      console.log('\nDiagnosis:');
      console.log('1. Check if GEMINI_API_KEY is set in .env');
      console.log('2. Check if Gemini API is responding');
      console.log('3. Check if response format is correct');
    } else {
      console.log('\n✅ Entity detection is WORKING!');
    }
  } catch (err) {
    console.error('\n❌ ERROR:', err.message);
    console.error('Stack:', err.stack);
  }
}

testEntityDetection().then(() => {
  process.exit(0);
}).catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
