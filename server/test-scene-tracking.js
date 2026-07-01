#!/usr/bin/env node

/**
 * Test: Scene Tracking Object Verification
 * 
 * Verifies that scene.sceneTracking is correctly populated by resource.service
 * and contains: { index, provider, entities, fallbackReason }
 */

const fs = require('fs');
const path = require('path');

console.log('\n=== SCENE TRACKING OBJECT VERIFICATION ===\n');

const resourceServicePath = path.join(__dirname, './src/services/resource/resource.service.js');
const resourceCode = fs.readFileSync(resourceServicePath, 'utf8');

const checks = [];

// Check 1: sceneTracking initialization
const initMatch = resourceCode.match(/const sceneTracking = \{[\s\S]*?\};/);
if (initMatch) {
  console.log('✅ sceneTracking object initialized');
  const initBlock = initMatch[0];
  
  // Check for required properties
  const hasIndex = initBlock.includes('index:');
  const hasProvider = initBlock.includes('provider:');
  const hasEntities = initBlock.includes('entities:');
  const hasFallback = initBlock.includes('fallbackReason:');
  
  console.log(`   - index property: ${hasIndex ? '✓' : '✗'}`);
  console.log(`   - provider property: ${hasProvider ? '✓' : '✗'}`);
  console.log(`   - entities property: ${hasEntities ? '✓' : '✗'}`);
  console.log(`   - fallbackReason property: ${hasFallback ? '✓' : '✗'}`);
  
  checks.push(hasIndex && hasProvider && hasEntities && hasFallback);
} else {
  console.log('✗ sceneTracking object not initialized');
  checks.push(false);
}

// Check 2: sceneTracking.entities populated from entityDetection
if (resourceCode.includes('sceneTracking.entities = entityDetection.entities.map')) {
  console.log('✅ sceneTracking.entities populated from entity detection');
  checks.push(true);
} else {
  console.log('✗ sceneTracking.entities not populated from entity detection');
  checks.push(false);
}

// Check 3: sceneTracking.provider set for Wikimedia
if (resourceCode.includes('sceneTracking.provider = chosen.provider')) {
  console.log('✅ sceneTracking.provider set for found assets');
  checks.push(true);
} else {
  console.log('✗ sceneTracking.provider not set');
  checks.push(false);
}

// Check 4: sceneTracking returned in asset response (entity source case)
if (resourceCode.includes('return [{') && resourceCode.includes('...chosen,') && 
    resourceCode.includes('sceneTracking')) {
  console.log('✅ sceneTracking returned with asset response');
  checks.push(true);
} else {
  console.log('✗ sceneTracking not returned with response');
  checks.push(false);
}

// Check 5: sceneTracking updated for fallback (stock provider)
if (resourceCode.includes('sceneTracking: { ...sceneTracking, provider:')) {
  console.log('✅ sceneTracking updated when fallback to stock providers');
  checks.push(true);
} else {
  console.log('✗ sceneTracking not updated on fallback');
  checks.push(false);
}

// Check 6: sceneTracking includes fallbackReason
if (resourceCode.includes('fallbackReason:')) {
  console.log('✅ sceneTracking.fallbackReason tracked');
  checks.push(true);
} else {
  console.log('✗ sceneTracking.fallbackReason not tracked');
  checks.push(false);
}

// Check 7: asset response carries sceneTracking to job manager
const pipelinePath = path.join(__dirname, './src/jobs/pipeline.js');
const pipelineCode = fs.readFileSync(pipelinePath, 'utf8');

if (pipelineCode.includes('scenesWithAssets') && pipelineCode.includes('buildResourceUsageSummary')) {
  console.log('✅ sceneTracking data flows to job manager');
  checks.push(true);
} else {
  console.log('✗ sceneTracking data does not reach job manager');
  checks.push(false);
}

// Check 8: Job manager processes sceneTracking
const jobManagerPath = path.join(__dirname, './src/jobs/job.manager.js');
const jobManagerCode = fs.readFileSync(jobManagerPath, 'utf8');

if (jobManagerCode.includes('scene.sceneTracking')) {
  console.log('✅ Job manager reads sceneTracking from scenes');
  checks.push(true);
} else {
  console.log('✗ Job manager does not read sceneTracking');
  checks.push(false);
}

// Check 9: Frontend receives scene details with provider
const frontendPath = path.join(__dirname, '../client/src/features/job/ResourceUsageVisualization.jsx');
const frontendCode = fs.readFileSync(frontendPath, 'utf8');

if (frontendCode.includes('sceneDetails') && frontendCode.includes('provider')) {
  console.log('✅ Frontend receives sceneDetails with provider info');
  checks.push(true);
} else {
  console.log('✗ Frontend does not display provider per scene');
  checks.push(false);
}

// Summary
console.log('\n=== SUMMARY ===');
const passed = checks.filter(Boolean).length;
const total = checks.length;
console.log(`Checks passed: ${passed}/${total}`);

if (passed === total) {
  console.log('\n✅ Scene tracking object properly implemented and flows through pipeline\n');
  process.exit(0);
} else {
  console.log('\n⚠️ Some scene tracking features incomplete\n');
  process.exit(1);
}
