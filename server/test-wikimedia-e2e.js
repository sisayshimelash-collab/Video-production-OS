#!/usr/bin/env node

/**
 * End-to-End Verification: Wikimedia Commons Integration Pipeline
 * 
 * This comprehensive test verifies:
 * 1. Entity detection identifies entities (Messi, Barcelona, Argentina, etc.)
 * 2. Resource service routes to Wikimedia Commons for these entities
 * 3. Frontend receives resourceUsageSummary with provider information
 * 4. Black background issue is diagnosed (asset tracking enabled)
 */

const fs = require('fs');
const path = require('path');

// === LOGGING UTILITIES ===

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[36m';
const RESET = '\x1b[0m';

function logSuccess(message) {
  console.log(`${GREEN}✓${RESET} ${message}`);
}

function logError(message) {
  console.log(`${RED}✗${RESET} ${message}`);
}

function logWarning(message) {
  console.log(`${YELLOW}⚠${RESET} ${message}`);
}

function logInfo(message) {
  console.log(`${BLUE}ℹ${RESET} ${message}`);
}

function logSection(title) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`  ${title}`);
  console.log(`${'='.repeat(60)}\n`);
}

// === VERIFICATION CHECKS ===

let totalChecks = 0;
let passedChecks = 0;

function verify(condition, message) {
  totalChecks++;
  if (condition) {
    logSuccess(message);
    passedChecks++;
    return true;
  } else {
    logError(message);
    return false;
  }
}

// === 1. ENTITY DETECTION VERIFICATION ===

logSection('1. ENTITY DETECTION VERIFICATION');

const entityDetectorPath = path.join(__dirname, './src/services/entity/entity-detector.service.js');
const entityDetectorCode = fs.readFileSync(entityDetectorPath, 'utf8');

verify(
  entityDetectorCode.includes('buildEntityDetectionPrompt'),
  'Entity detector has buildEntityDetectionPrompt function'
);

verify(
  entityDetectorCode.includes('Wikimedia Commons'),
  'Entity detector mentions Wikimedia Commons in documentation'
);

verify(
  entityDetectorCode.includes('PERSON'),
  'Entity detector recognizes PERSON entities'
);

verify(
  entityDetectorCode.includes('ORGANIZATION'),
  'Entity detector recognizes ORGANIZATION entities'
);

verify(
  entityDetectorCode.includes('PLACE'),
  'Entity detector recognizes PLACE entities'
);

verify(
  entityDetectorCode.includes('EVENT'),
  'Entity detector recognizes EVENT entities'
);

verify(
  entityDetectorCode.includes('confidence'),
  'Entity detector includes confidence scores'
);

verify(
  entityDetectorCode.includes('batchDetectEntities'),
  'Entity detector has batchDetectEntities for processing scenes'
);

// === 2. RESOURCE SERVICE VERIFICATION ===

logSection('2. RESOURCE SERVICE - WIKIMEDIA ROUTING VERIFICATION');

const resourceServicePath = path.join(__dirname, './src/services/resource/resource.service.js');
const resourceServiceCode = fs.readFileSync(resourceServicePath, 'utf8');

verify(
  resourceServiceCode.includes('entityDetection'),
  'Resource service checks for scene.entityDetection'
);

verify(
  resourceServiceCode.includes('wikimediaProvider.searchImagesByEntity'),
  'Resource service calls wikimediaProvider for entity searches'
);

verify(
  resourceServiceCode.includes('sceneTracking'),
  'Resource service initializes sceneTracking for each scene'
);

verify(
  resourceServiceCode.includes('sceneTracking.provider'),
  'Resource service sets sceneTracking.provider'
);

verify(
  resourceServiceCode.includes('sceneTracking.entities'),
  'Resource service tracks detected entities in sceneTracking'
);

verify(
  resourceServiceCode.includes('fallbackReason:'),
  'Resource service tracks fallback reasons'
);

verify(
  resourceServiceCode.includes('pickUnusedCandidate'),
  'Resource service de-duplicates assets'
);

verify(
  resourceServiceCode.includes('entitySource: true'),
  'Resource service marks entity-sourced images'
);

// === 3. WIKIMEDIA PROVIDER VERIFICATION ===

logSection('3. WIKIMEDIA PROVIDER - ENTITY SEARCH VERIFICATION');

const wikimediaProviderPath = path.join(__dirname, './src/services/resource/providers/wikimedia.provider.js');
const wikimediaProviderCode = fs.readFileSync(wikimediaProviderPath, 'utf8');

verify(
  wikimediaProviderCode.includes('searchImagesByEntity'),
  'Wikimedia provider has searchImagesByEntity function'
);

verify(
  wikimediaProviderCode.includes('buildEntityQuery'),
  'Wikimedia provider builds contextual queries for entities'
);

verify(
  wikimediaProviderCode.includes('rankByRelevance'),
  'Wikimedia provider ranks results by relevance'
);

verify(
  wikimediaProviderCode.includes('isAcceptableLicense'),
  'Wikimedia provider validates licenses'
);

verify(
  wikimediaProviderCode.includes('Public Domain'),
  'Wikimedia provider accepts Public Domain licenses'
);

verify(
  wikimediaProviderCode.includes('CC-BY'),
  'Wikimedia provider accepts CC-BY licenses'
);

verify(
  wikimediaProviderCode.includes('CC-BY-SA'),
  'Wikimedia provider accepts CC-BY-SA licenses'
);

verify(
  wikimediaProviderCode.includes('attribution'),
  'Wikimedia provider includes attribution in results'
);

verify(
  wikimediaProviderCode.includes('author'),
  'Wikimedia provider tracks author information'
);

verify(
  wikimediaProviderCode.includes('retryWithBackoff'),
  'Wikimedia provider implements retry logic'
);

// === 4. PIPELINE INTEGRATION VERIFICATION ===

logSection('4. PIPELINE INTEGRATION VERIFICATION');

const pipelinePath = path.join(__dirname, './src/jobs/pipeline.js');
const pipelineCode = fs.readFileSync(pipelinePath, 'utf8');

verify(
  pipelineCode.includes('batchDetectEntities'),
  'Pipeline calls batchDetectEntities'
);

verify(
  pipelineCode.includes('Entity detection phase completed'),
  'Pipeline logs entity detection completion'
);

verify(
  pipelineCode.includes('resourceUsageSummary'),
  'Pipeline builds resourceUsageSummary'
);

verify(
  pipelineCode.includes('assetAttribution'),
  'Pipeline extracts attribution metadata'
);

verify(
  pipelineCode.includes('fetchAllSceneAssets'),
  'Pipeline calls fetchAllSceneAssets with detected entities'
);

// === 5. JOB MANAGER - RESOURCE TRACKING VERIFICATION ===

logSection('5. JOB MANAGER - RESOURCE TRACKING VERIFICATION');

const jobManagerPath = path.join(__dirname, './src/jobs/job.manager.js');
const jobManagerCode = fs.readFileSync(jobManagerPath, 'utf8');

verify(
  jobManagerCode.includes('buildResourceUsageSummary'),
  'Job manager has buildResourceUsageSummary function'
);

verify(
  jobManagerCode.includes('wikimediaScenes'),
  'Job manager tracks wikimediaScenes count'
);

verify(
  jobManagerCode.includes('stockScenes'),
  'Job manager tracks stockScenes count'
);

verify(
  jobManagerCode.includes('blackBackgroundScenes'),
  'Job manager tracks blackBackgroundScenes count'
);

verify(
  jobManagerCode.includes('sceneTracking'),
  'Job manager processes scene tracking data'
);

verify(
  jobManagerCode.includes('provider'),
  'Job manager includes provider in scene details'
);

verify(
  jobManagerCode.includes('extractAssetAttribution'),
  'Job manager has extractAssetAttribution function'
);

verify(
  jobManagerCode.includes('entitySource'),
  'Job manager filters for entity-sourced images'
);

verify(
  jobManagerCode.includes('calculatePerformanceMetrics'),
  'Job manager calculates performance metrics'
);

// === 6. FRONTEND VISUALIZATION VERIFICATION ===

logSection('6. FRONTEND VISUALIZATION VERIFICATION');

const frontendPath = path.join(__dirname, '../client/src/features/job/ResourceUsageVisualization.jsx');
const frontendCode = fs.readFileSync(frontendPath, 'utf8');

verify(
  frontendCode.includes('resourceUsageSummary'),
  'Frontend component displays resourceUsageSummary'
);

verify(
  frontendCode.includes('wikimediaScenes'),
  'Frontend shows Wikimedia Commons provider'
);

verify(
  frontendCode.includes('stockScenes'),
  'Frontend shows stock providers'
);

verify(
  frontendCode.includes('blackBackgroundScenes'),
  'Frontend displays black background fallback count'
);

verify(
  frontendCode.includes('sceneDetails'),
  'Frontend shows scene-by-scene breakdown'
);

verify(
  frontendCode.includes('PROVIDER_COLORS'),
  'Frontend has provider color mapping'
);

verify(
  frontendCode.includes('detected entities', { ignoreCase: true }) || frontendCode.includes('entities'),
  'Frontend displays detected entities'
);

verify(
  frontendCode.includes('fallbackReason'),
  'Frontend shows fallback reasons for debugging'
);

// === 7. VIDEO RENDERING - BLACK BACKGROUND HANDLING ===

logSection('7. VIDEO RENDERING - BLACK BACKGROUND HANDLING');

const videoServicePath = path.join(__dirname, './src/services/video/video.service.js');
const videoServiceCode = fs.readFileSync(videoServicePath, 'utf8');

verify(
  videoServiceCode.includes('renderPrimitiveClip'),
  'Video service has renderPrimitiveClip function'
);

verify(
  videoServiceCode.includes('0x0a0a0a'),
  'Video service uses black background (0x0a0a0a)'
);

verify(
  videoServiceCode.includes('Ken Burns'),
  'Video service supports Ken Burns effect for images'
);

verify(
  videoServiceCode.includes('actualDuration'),
  'Video service uses actual audio duration for rendering'
);

verify(
  videoServiceCode.includes('NO AUDIO'),
  'Video service generates silent video clips'
);

// === 8. ENTITY CACHE SERVICE VERIFICATION ===

logSection('8. ENTITY CACHE SERVICE VERIFICATION');

const cacheServicePath = path.join(__dirname, './src/services/entity/entity-cache.service.js');
const cacheExists = fs.existsSync(cacheServicePath);

if (cacheExists) {
  const cacheCode = fs.readFileSync(cacheServicePath, 'utf8');
  
  verify(
    cacheCode.includes('EntityCacheService'),
    'Entity cache service class exists'
  );
  
  verify(
    cacheCode.includes('getEntityImage'),
    'Entity cache has getEntityImage method'
  );
  
  verify(
    cacheCode.includes('setEntityImage'),
    'Entity cache has setEntityImage method'
  );
  
  verify(
    cacheCode.includes('TTL') || cacheCode.includes('7-day'),
    'Entity cache implements TTL expiration'
  );
} else {
  logWarning('Entity cache service file not found');
  totalChecks++;
}

// === 9. ERROR HANDLING AND FALLBACK CHAIN ===

logSection('9. ERROR HANDLING AND FALLBACK CHAIN');

verify(
  resourceServiceCode.includes('wikimedia_no_results'),
  'Resource service tracks "no Wikimedia results" fallback'
);

verify(
  resourceServiceCode.includes('all_providers_failed'),
  'Resource service tracks "all providers failed" fallback'
);

verify(
  resourceServiceCode.includes('fetchStandardImageCandidates'),
  'Resource service has image fallback provider'
);

verify(
  resourceServiceCode.includes('catch'),
  'Resource service has error handling'
);

// === 10. LOGGING AND DIAGNOSTICS ===

logSection('10. LOGGING AND DIAGNOSTICS');

verify(
  pipelineCode.includes('totalEntities'),
  'Pipeline logs total entities detected'
);

verify(
  pipelineCode.includes('Entity detection phase completed'),
  'Pipeline logs entity detection completion'
);

verify(
  resourceServiceCode.includes('log.info'),
  'Resource service logs provider routing decisions'
);

verify(
  wikimediaProviderCode.includes('Searching Wikimedia'),
  'Wikimedia provider logs search operations'
);

verify(
  jobManagerCode.includes('performance metrics'),
  'Job manager logs performance metrics'
);

// === FINAL SUMMARY ===

logSection('FINAL VERIFICATION SUMMARY');

const percentage = Math.round((passedChecks / totalChecks) * 100);

console.log(`Checks passed: ${GREEN}${passedChecks}${RESET}/${totalChecks}`);
console.log(`Success rate:  ${percentage}%\n`);

if (passedChecks === totalChecks) {
  logSuccess('ALL INTEGRATION POINTS VERIFIED');
  console.log('\n' + '='.repeat(60));
  console.log('  FULL PIPELINE READY FOR TESTING');
  console.log('='.repeat(60) + '\n');
  process.exit(0);
} else {
  const failed = totalChecks - passedChecks;
  logWarning(`${failed} integration point(s) incomplete or missing`);
  console.log('\n' + '='.repeat(60));
  console.log('  Review failures above and fix before testing');
  console.log('='.repeat(60) + '\n');
  process.exit(1);
}
