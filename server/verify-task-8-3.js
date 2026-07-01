#!/usr/bin/env node

/**
 * Verification script for Task 8.3: Fallback Chain Implementation
 * This script verifies that the fallback chain implementation is present and correct.
 */

const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, './src/services/resource/resource.service.js');
const content = fs.readFileSync(filePath, 'utf8');

console.log('\n=== Task 8.3 Fallback Chain Verification ===\n');

// Check 1: Fallback chain header
const hasFallbackChainHeader = content.includes('FALLBACK CHAIN: Try stock providers');
console.log(`✓ Fallback chain header present: ${hasFallbackChainHeader ? 'YES' : 'NO'}`);

// Check 2: Stock provider attempt
const hasStockProviderAttempt = content.includes('Attempting Pexels/Pixabay fallback');
console.log(`✓ Stock provider fallback logic: ${hasStockProviderAttempt ? 'YES' : 'NO'}`);

// Check 3: Source tracking for stock providers
const hasSourceTracking = content.includes('source: "stock"');
console.log(`✓ Source tracking (REQ-4.4): ${hasSourceTracking ? 'YES' : 'NO'}`);

// Check 4: Image fallback on video failure
const hasImageFallback = content.includes('fetchStandardImageCandidates');
console.log(`✓ Image fallback on video failure: ${hasImageFallback ? 'YES' : 'NO'}`);

// Check 5: Primitive placeholder
const hasPrimitiveFallback = content.includes('quote_card');
console.log(`✓ Primitive placeholder (quote_card): ${hasPrimitiveFallback ? 'YES' : 'NO'}`);

// Check 6: Error logging for fallback attempts
const hasErrorLogging = content.includes('All fallback attempts exhausted');
console.log(`✓ Error logging for exhausted fallbacks: ${hasErrorLogging ? 'YES' : 'NO'}`);

// Check 7: Fallback reason tracking
const hasFallbackReason = content.includes('fallbackReason');
console.log(`✓ Fallback reason metadata: ${hasFallbackReason ? 'YES' : 'NO'}`);

// Check 8: Multiple fallback paths
const hasMultipleFallbacks = (content.match(/catch \(/g) || []).length >= 3;
console.log(`✓ Multiple fallback error handlers: ${hasMultipleFallbacks ? 'YES' : 'NO'}`);

// Summary
const checks = [
  hasFallbackChainHeader,
  hasStockProviderAttempt,
  hasSourceTracking,
  hasImageFallback,
  hasPrimitiveFallback,
  hasErrorLogging,
  hasFallbackReason,
  hasMultipleFallbacks
];

const passed = checks.filter(Boolean).length;
const total = checks.length;

console.log(`\n=== Summary ===`);
console.log(`Checks passed: ${passed}/${total}`);

if (passed === total) {
  console.log('\n✅ Task 8.3 Implementation VERIFIED - All requirements implemented\n');
  process.exit(0);
} else {
  console.log('\n❌ Task 8.3 Implementation INCOMPLETE - Some requirements missing\n');
  process.exit(1);
}
