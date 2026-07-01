#!/usr/bin/env node
'use strict';

const axios = require('axios');

async function testWikimediaRateLimiting() {
  console.log('\n=== WIKIMEDIA RATE LIMITING TEST ===\n');
  console.log('Testing rapid successive requests (simulating entity searches)\n');

  const API_BASE = 'https://commons.wikimedia.org/w/api.php';
  const queries = ['Messi', 'Barcelona', 'Argentina', 'Spain', 'La Masia', 'Real Madrid'];
  
  let lastRequestTime = 0;
  const REQUEST_DELAY_MS = 500;

  async function enforceRateLimit() {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;
    
    if (timeSinceLastRequest < REQUEST_DELAY_MS) {
      const delayNeeded = REQUEST_DELAY_MS - timeSinceLastRequest;
      console.log(`  ⏱️ Rate limit: waiting ${delayNeeded}ms...`);
      await new Promise(resolve => setTimeout(resolve, delayNeeded));
    }
    
    lastRequestTime = Date.now();
  }

  for (const query of queries) {
    try {
      await enforceRateLimit();
      
      const startTime = Date.now();
      console.log(`\n[${new Date().toLocaleTimeString()}] Searching: "${query}"`);
      
      const response = await axios.get(API_BASE, {
        params: {
          action: 'query',
          list: 'search',
          srnamespace: 6,
          srsearch: query,
          format: 'json',
        },
        headers: {
          'User-Agent': 'VideoProductionOS/1.0 (testing) axios',
        },
        timeout: 12000,
      });

      const duration = Date.now() - startTime;
      const results = response.data?.query?.search || [];
      console.log(`✅ SUCCESS (${duration}ms): Found ${results.length} results`);
      
    } catch (err) {
      const status = err.response?.status;
      console.log(`❌ FAILED (${status}): ${err.message}`);
      
      if (status === 429) {
        console.log('   429 = Rate limited (too many requests)');
        console.log('   Rate limiting needs adjustment!');
      } else if (status === 403) {
        console.log('   403 = Forbidden (bad request)');
      }
    }
  }

  console.log('\n=== TEST COMPLETE ===\n');
  console.log('If all show ✅ SUCCESS, rate limiting is working!\n');
}

testWikimediaRateLimiting().catch(console.error);
