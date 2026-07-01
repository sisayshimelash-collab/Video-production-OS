#!/usr/bin/env node

/**
 * Diagnostic: Check what's really happening with entity detection
 */

const fs = require('fs');
const path = require('path');

require('dotenv').config();

console.log('\n=== ENTITY DETECTION DIAGNOSTIC ===\n');

// Check 1: API Key
console.log('1. API Key Check:');
const apiKey = process.env.VPOS_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.log('   ❌ NO API KEY FOUND');
  console.log('   Checked: VPOS_GEMINI_API_KEY, GEMINI_API_KEY');
} else {
  console.log(`   ✅ API Key found: ${apiKey.substring(0, 10)}...`);
}

// Check 2: Code changes
console.log('\n2. Code Changes Check:');
const entityDetectorPath = path.join(__dirname, './src/services/entity/entity-detector.service.js');
const detectorCode = fs.readFileSync(entityDetectorPath, 'utf8');
const hasModelChain = detectorCode.includes('const modelChain = [');
const hasRetryLoop = detectorCode.includes('for (let attempt = 1; attempt <= maxRetries; attempt++)');

console.log(`   Model chain array: ${hasModelChain ? '✅' : '❌'}`);
console.log(`   Retry loop: ${hasRetryLoop ? '✅' : '❌'}`);

// Check 3: Google GenAI package
console.log('\n3. Google GenAI Package Check:');
try {
  const { GoogleGenAI } = require('@google/genai');
  console.log('   ✅ @google/genai package installed');
} catch (err) {
  console.log(`   ❌ @google/genai not found: ${err.message}`);
}

// Check 4: Test actual entity detection
console.log('\n4. Running Entity Detection Test...\n');

(async () => {
  try {
    const { batchDetectEntities } = require('./src/services/entity/entity-detector.service.js');

    const logger = {
      info: (data, msg) => console.log(`[INFO] ${msg}`),
      warn: (data, msg) => console.log(`[WARN] ${msg}`),
      error: (data, msg) => console.log(`[ERROR] ${msg} - ${data?.error || data?.err || ''}`),
      debug: (data, msg) => console.log(`[DEBUG] ${msg}`),
    };

    const scenes = [
      {
        index: 0,
        text: 'Lionel Messi scored for Barcelona',
      },
    ];

    const script = 'Documentary about Messi';

    console.log('   Calling batchDetectEntities()...\n');
    
    const result = await batchDetectEntities(scenes, script, logger);

    console.log('\n   Result:');
    const entities = result[0]?.entityDetection?.entities || [];
    console.log(`   Entities detected: ${entities.length}`);
    
    if (entities.length > 0) {
      console.log('   ✅ ENTITY DETECTION WORKING!');
      entities.forEach(e => {
        console.log(`      - ${e.name} (${e.type}, ${(e.confidence * 100).toFixed(0)}%)`);
      });
    } else {
      console.log('   ❌ NO ENTITIES DETECTED - Something is wrong');
    }

  } catch (err) {
    console.log(`   ❌ ERROR: ${err.message}`);
    console.log(`      Stack: ${err.stack.split('\n')[1]}`);
  }

  process.exit(0);
})();
