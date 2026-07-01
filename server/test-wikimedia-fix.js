#!/usr/bin/env node
'use strict';

const axios = require('axios');

async function testWikimediaFix() {
  console.log('\n=== WIKIMEDIA API 403 FIX TEST ===\n');

  const API_BASE = 'https://commons.wikimedia.org/w/api.php';
  const queries = ['Lionel Messi', 'FC Barcelona', 'Argentina national football team'];

  for (const query of queries) {
    try {
      console.log(`Testing: "${query}"`);
      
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

      const results = response.data?.query?.search || [];
      console.log(`✅ SUCCESS: Found ${results.length} results`);
      
      if (results.length > 0) {
        console.log(`   Sample: ${results[0].title}`);
      }
    } catch (err) {
      console.log(`❌ FAILED: ${err.message}`);
      if (err.response?.status === 403) {
        console.log('   Status 403 - Wikimedia rejected the request');
        console.log('   This should be FIXED now with User-Agent header');
      }
    }
  }

  console.log('\n=== TEST COMPLETE ===\n');
  console.log('If all show ✅ SUCCESS, the Wikimedia 403 fix is working!\n');
}

testWikimediaFix().catch(console.error);
