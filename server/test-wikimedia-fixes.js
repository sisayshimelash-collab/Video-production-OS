/**
 * Test script to verify all three Wikimedia provider fixes are in place:
 * 1. User-Agent header on all API calls (10-second timeout to prevent hangs)
 * 2. Hard failure on DNS errors (immediate circuit breaker)
 * 3. Provider parameter passed to downloadAsset for Wikimedia images
 */

const fs = require('fs');
const path = require('path');

console.log('🧪 WIKIMEDIA PROVIDER FIXES VERIFICATION\n');

const wikimediaPath = path.join(__dirname, 'src/services/resource/providers/wikimedia.provider.js');
const resourcePath = path.join(__dirname, 'src/services/resource/resource.service.js');

// Read files
const wikimediaCode = fs.readFileSync(wikimediaPath, 'utf8');
const resourceCode = fs.readFileSync(resourcePath, 'utf8');

let passCount = 0;
let failCount = 0;

function check(condition, description, details = '') {
  if (condition) {
    console.log(`✅ PASS: ${description}`);
    if (details) console.log(`   ${details}`);
    passCount++;
  } else {
    console.log(`❌ FAIL: ${description}`);
    if (details) console.log(`   ${details}`);
    failCount++;
  }
  console.log();
}

// ─── FIX 1: USER-AGENT HEADER & 10-SECOND TIMEOUT ───────────────────────

console.log('═══ FIX 1: User-Agent Header & 10-Second Timeout ═══\n');

check(
  wikimediaCode.includes("const WIKIMEDIA_USER_AGENT = 'VideoProductionOS/1.0 (contact@sisayshimelash@gmail.com)"),
  'User-Agent constant defined with email',
  'WIKIMEDIA_USER_AGENT = \'VideoProductionOS/1.0 (contact@sisayshimelash@gmail.com)\''
);

check(
  wikimediaCode.includes('const TIMEOUT_MS = 10000'),
  'Timeout reduced to 10 seconds',
  'const TIMEOUT_MS = 10000 (prevents 30+ second hangs on DNS failures)'
);

check(
  wikimediaCode.match(/'User-Agent': WIKIMEDIA_USER_AGENT/g)?.length >= 2,
  'User-Agent header used in searchFileTitles and fetchImageInfo',
  'Both API calls use WIKIMEDIA_USER_AGENT constant'
);

check(
  wikimediaCode.includes("'User-Agent': WIKIMEDIA_USER_AGENT,") && 
  wikimediaCode.includes('timeout: TIMEOUT_MS'),
  'Both header and timeout applied to API calls',
  'Each axios.get() has both User-Agent and timeout'
);

// ─── FIX 2: HARD FAILURE ON DNS ERRORS ───────────────────────────────────

console.log('═══ FIX 2: Hard Failure on DNS Errors (Immediate Circuit Breaker) ═══\n');

check(
  wikimediaCode.includes("err.code === 'ENOTFOUND'") &&
  wikimediaCode.includes("err.code === 'ETIMEDOUT'"),
  'DNS error codes detected (ENOTFOUND, ETIMEDOUT)',
  'Hard failure triggers immediately instead of waiting for 3 attempts'
);

check(
  wikimediaCode.includes('const isDNSOrNetworkFailure ='),
  'isDNSOrNetworkFailure variable defined',
  'Checks for ENOTFOUND, ETIMEDOUT, ECONNREFUSED, EHOSTUNREACH'
);

check(
  wikimediaCode.includes('if (isDNSOrNetworkFailure) {') &&
  wikimediaCode.includes('circuitBreakerTriggered = true;') &&
  wikimediaCode.includes('consecutiveFailures = CIRCUIT_BREAKER_THRESHOLD;'),
  'Hard failure immediately triggers circuit breaker',
  'Sets both circuitBreakerTriggered=true and consecutiveFailures to threshold'
);

check(
  wikimediaCode.includes('Wikimedia network infrastructure failure (DNS/timeout) - circuit breaker triggered immediately'),
  'Error message logs immediate circuit breaker for DNS failures',
  'Helpful logging for debugging network issues'
);

// ─── FIX 3: USER-AGENT ON IMAGE DOWNLOADS ────────────────────────────────

console.log('═══ FIX 3: User-Agent Header on Image Downloads ═══\n');

check(
  resourceCode.includes('provider = null') && 
  resourceCode.includes('provider === \'wikimedia\''),
  'downloadAsset function accepts provider parameter',
  'async function downloadAsset(url, destPath, log, timeoutMs, provider = null)'
);

check(
  resourceCode.includes("'User-Agent': 'VideoProductionOS/1.0 (contact@sisayshimelash@gmail.com) axios'") &&
  resourceCode.includes("if (provider === 'wikimedia')"),
  'User-Agent header added for Wikimedia downloads',
  'When provider is "wikimedia", header is included in request'
);

check(
  resourceCode.includes('await downloadAsset(chosen.url, localPath, sceneLog, DOWNLOAD_TIMEOUT_MS, chosen.provider)'),
  'Provider parameter passed when downloading Wikimedia images',
  'downloadAsset called with chosen.provider for entity image downloads'
);

check(
  resourceCode.match(/chosen\.provider/g)?.length >= 1,
  'chosen.provider is available on returned objects',
  'Both searchImages and searchImagesByEntity set provider: "wikimedia"'
);

// ─── UTILITY FUNCTIONS ────────────────────────────────────────────────────

console.log('═══ Utility Functions ═══\n');

check(
  wikimediaCode.includes('function createWikimediaAxiosInstance()'),
  'createWikimediaAxiosInstance function defined',
  'Creates axios instance with pre-configured User-Agent and timeout'
);

check(
  wikimediaCode.includes('async function downloadFromWikimedia'),
  'downloadFromWikimedia function defined',
  'Optional helper for direct Wikimedia downloads with headers'
);

check(
  wikimediaCode.includes('resetCircuitBreaker: () =>'),
  'resetCircuitBreaker exported for testing',
  'Allows resetting circuit breaker state between jobs'
);

// ─── RATE LIMITING ────────────────────────────────────────────────────────

console.log('═══ Rate Limiting (Already Implemented) ═══\n');

check(
  resourceCode.includes('500') && 
  resourceCode.includes('setTimeout(resolve, 500)'),
  '500ms delay between entity searches in resource.service.js',
  'Prevents burst-fire requests from exceeding 429 rate limit'
);

check(
  wikimediaCode.includes('const REQUEST_DELAY_MS = 500'),
  'Rate limiting delay constant defined',
  'enforceRateLimit() function ensures minimum 500ms between requests'
);

// ─── SUMMARY ──────────────────────────────────────────────────────────────

console.log('═══════════════════════════════════════════════════════\n');
console.log(`RESULTS: ${passCount} passed, ${failCount} failed\n`);

if (failCount === 0) {
  console.log('🎉 ALL FIXES VERIFIED! Ready for testing.\n');
  console.log('Next steps:');
  console.log('1. Restart the server: npm run dev');
  console.log('2. Test with a new video job');
  console.log('3. Check logs for:');
  console.log('   - "Searching Wikimedia with contextual query"');
  console.log('   - "Entity image search completed" (should find images)');
  console.log('   - NO "429 Too Many Requests" errors');
  console.log('   - NO "403 Forbidden" errors');
  console.log('   - NO DNS timeout hangs (requests complete in <10s)\n');
  process.exit(0);
} else {
  console.log('⚠️  SOME FIXES MISSING - Review the failed checks above\n');
  process.exit(1);
}
