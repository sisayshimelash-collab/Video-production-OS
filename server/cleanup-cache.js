#!/usr/bin/env node

/**
 * Cache Cleanup Utility
 * 
 * Removes all cached images, videos, audio files, and job directories
 * to free up storage space and eliminate redundant generated content.
 * 
 * Usage:
 *   node cleanup-cache.js          # Remove old jobs (30 days+)
 *   node cleanup-cache.js --all    # Remove ALL jobs and cache
 *   node cleanup-cache.js --help   # Show help
 */

'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');

// Import config to get storage paths
const config = require('./src/config');

const storage = {
  jobs: config.storage.jobs,
  cacheAssets: config.storage.cache.assets,
  cacheTts: config.storage.cache.tts,
  exports: config.storage.exports,
};

// ANSI color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  bold: '\x1b[1m',
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function getDirectorySize(dirPath) {
  try {
    let size = 0;
    const files = fs.readdirSync(dirPath, { withFileTypes: true });
    
    for (const file of files) {
      const fullPath = path.join(dirPath, file.name);
      if (file.isDirectory()) {
        size += getDirectorySize(fullPath);
      } else {
        size += fs.statSync(fullPath).size;
      }
    }
    
    return size;
  } catch (err) {
    return 0;
  }
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getJobAge(jobId) {
  const jobPath = path.join(storage.jobs, jobId);
  const statePath = path.join(jobPath, 'state.json');
  
  try {
    const stats = fs.statSync(statePath);
    const now = Date.now();
    const ageMs = now - stats.mtime.getTime();
    const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));
    return ageDays;
  } catch {
    return 0;
  }
}

function deleteRecursive(dirPath) {
  try {
    if (fs.existsSync(dirPath)) {
      fs.readdirSync(dirPath).forEach(file => {
        const curPath = path.join(dirPath, file);
        if (fs.lstatSync(curPath).isDirectory()) {
          deleteRecursive(curPath);
        } else {
          fs.unlinkSync(curPath);
        }
      });
      fs.rmdirSync(dirPath);
      return true;
    }
  } catch (err) {
    log(`Error deleting ${dirPath}: ${err.message}`, 'red');
    return false;
  }
  return false;
}

function emptyDirectory(dirPath) {
  try {
    // Create directory if it doesn't exist
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
      log(`Created directory: ${dirPath}`, 'blue');
      return 0;
    }
    
    const files = fs.readdirSync(dirPath);
    let count = 0;
    
    for (const file of files) {
      const curPath = path.join(dirPath, file);
      if (fs.lstatSync(curPath).isDirectory()) {
        deleteRecursive(curPath);
        count++;
      } else {
        fs.unlinkSync(curPath);
        count++;
      }
    }
    
    return count;
  } catch (err) {
    log(`Error emptying ${dirPath}: ${err.message}`, 'red');
  }
  return 0;
}

function ensureDirectoryExists(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
      log(`Created directory: ${dirPath}`, 'blue');
      return true;
    }
    return false;
  } catch (err) {
    log(`Error creating directory ${dirPath}: ${err.message}`, 'red');
    return false;
  }
}

function showHelp() {
  log(`
${colors.bold}Cache Cleanup Utility${colors.reset}

${colors.bold}Usage:${colors.reset}
  node cleanup-cache.js              Remove jobs older than 30 days + all cache
  node cleanup-cache.js --all        Remove ALL jobs and cache immediately
  node cleanup-cache.js --jobs-only  Remove only job directories (30+ days old)
  node cleanup-cache.js --cache-only Remove only cache files (TTS + Assets)
  node cleanup-cache.js --status     Show storage usage without deleting
  node cleanup-cache.js --help       Show this help message

${colors.bold}What gets cleaned:${colors.reset}
  1. Job directories (${storage.jobs})
     - Stores generated videos, audio, images per job
     - Removed if older than 30 days (or --all flag)
  
  2. TTS Cache (${storage.cacheTts})
     - Cached audio files from text-to-speech
     - Always removed with --cache-only or default
  
  3. Asset Cache (${storage.cacheAssets})
     - Downloaded images from Pexels/Pixabay/Wikimedia
     - Always removed with --cache-only or default
  
  4. Entity Cache (per-job entity-cache.json)
     - Stored in each job directory
     - Removed with jobs

${colors.bold}Examples:${colors.reset}
  node cleanup-cache.js              # Default: cleanup old jobs + all cache
  node cleanup-cache.js --status     # Check storage usage
  node cleanup-cache.js --all        # DELETE EVERYTHING (use with caution!)
  node cleanup-cache.js --cache-only # Keep jobs, only clean cache

${colors.bold}Warning:${colors.reset}
  This operation is IRREVERSIBLE. Make sure you've backed up any important files.
  `, 'blue');
}

function showStatus() {
  log(`\n${colors.bold}=== Storage Usage Status ===${colors.reset}\n`);
  
  const status = {
    'Job Directory': { path: storage.jobs, size: 0 },
    'TTS Cache': { path: storage.cacheTts, size: 0 },
    'Asset Cache': { path: storage.cacheAssets, size: 0 },
    'Exports': { path: storage.exports, size: 0 },
  };
  
  let totalSize = 0;
  
  for (const [name, info] of Object.entries(status)) {
    if (fs.existsSync(info.path)) {
      info.size = getDirectorySize(info.path);
      totalSize += info.size;
      log(`${name.padEnd(20)}: ${formatBytes(info.size).padStart(10)}  (${info.path})`, 'yellow');
    } else {
      log(`${name.padEnd(20)}: ${formatBytes(0).padStart(10)}  (not found)`, 'blue');
    }
  }
  
  log(`${'TOTAL'.padEnd(20)}: ${formatBytes(totalSize).padStart(10)}\n`, 'green');
  
  // Show job count and ages
  if (fs.existsSync(storage.jobs)) {
    const jobs = fs.readdirSync(storage.jobs);
    log(`${colors.bold}Jobs:${colors.reset} ${jobs.length} total\n`);
    
    if (jobs.length > 0) {
      const jobAges = jobs.map(jobId => ({
        jobId,
        age: getJobAge(jobId),
        size: getDirectorySize(path.join(storage.jobs, jobId))
      })).sort((a, b) => b.age - a.age);
      
      log('Recent jobs:');
      jobAges.slice(0, 10).forEach(({ jobId, age, size }) => {
        const ageStr = age === 0 ? 'Today' : `${age} days ago`;
        log(`  ${jobId.padEnd(20)} ${ageStr.padEnd(15)} ${formatBytes(size).padStart(10)}`);
      });
      
      const oldJobs = jobAges.filter(j => j.age >= 30);
      if (oldJobs.length > 0) {
        log(`\n${colors.yellow}${oldJobs.length} jobs older than 30 days (eligible for removal)${colors.reset}`);
      }
    }
  }
}

async function confirm(message) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise(resolve => {
    rl.question(`${colors.bold}${colors.yellow}${message}${colors.reset} (yes/no): `, answer => {
      rl.close();
      resolve(answer.toLowerCase() === 'yes' || answer.toLowerCase() === 'y');
    });
  });
}

async function cleanup(options = {}) {
  const removeAll = options.all || false;
  const jobsOnly = options.jobsOnly || false;
  const cacheOnly = options.cacheOnly || false;
  const statusOnly = options.status || false;
  
  if (statusOnly) {
    showStatus();
    return;
  }
  
  log(`\n${colors.bold}=== Cache Cleanup Utility ===${colors.reset}\n`);
  
  // Show what will be deleted
  let totalSize = 0;
  let stats = {};
  
  if (!cacheOnly) {
    log(`${colors.yellow}Job Directories:${colors.reset}`);
    
    if (fs.existsSync(storage.jobs)) {
      const jobs = fs.readdirSync(storage.jobs);
      let jobsToDelete = 0;
      let jobsSize = 0;
      
      for (const jobId of jobs) {
        const age = getJobAge(jobId);
        const jobPath = path.join(storage.jobs, jobId);
        const size = getDirectorySize(jobPath);
        
        if (removeAll || age >= 30) {
          jobsToDelete++;
          jobsSize += size;
        }
      }
      
      if (jobsToDelete > 0) {
        log(`  Will delete: ${jobsToDelete} jobs (${formatBytes(jobsSize)})`);
        stats.jobsToDelete = jobsToDelete;
        stats.jobsSize = jobsSize;
        totalSize += jobsSize;
      } else {
        log(`  No jobs eligible for deletion`);
      }
    }
  }
  
  if (!jobsOnly) {
    log(`${colors.yellow}TTS Cache:${colors.reset}`);
    if (fs.existsSync(storage.cacheTts)) {
      const ttsSize = getDirectorySize(storage.cacheTts);
      if (ttsSize > 0) {
        log(`  Will delete: TTS cache (${formatBytes(ttsSize)})`);
        stats.ttsSize = ttsSize;
        totalSize += ttsSize;
      }
    }
    
    log(`${colors.yellow}Asset Cache:${colors.reset}`);
    if (fs.existsSync(storage.cacheAssets)) {
      const assetSize = getDirectorySize(storage.cacheAssets);
      if (assetSize > 0) {
        log(`  Will delete: Asset cache (${formatBytes(assetSize)})`);
        stats.assetSize = assetSize;
        totalSize += assetSize;
      }
    }
  }
  
  if (totalSize === 0) {
    log(`\n${colors.green}No files to delete. Storage is clean!${colors.reset}\n`);
    return;
  }
  
  log(`\n${colors.bold}Total size to delete: ${formatBytes(totalSize)}${colors.reset}\n`);
  
  // Confirm before deleting
  const confirmed = await confirm('Proceed with deletion?');
  
  if (!confirmed) {
    log(`${colors.yellow}Cleanup cancelled.${colors.reset}\n`);
    return;
  }
  
  // Perform deletion
  log(`\n${colors.bold}Deleting files...${colors.reset}\n`);
  
  if (!cacheOnly && fs.existsSync(storage.jobs)) {
    const jobs = fs.readdirSync(storage.jobs);
    let deleted = 0;
    
    for (const jobId of jobs) {
      const age = getJobAge(jobId);
      if (removeAll || age >= 30) {
        const jobPath = path.join(storage.jobs, jobId);
        if (deleteRecursive(jobPath)) {
          log(`✓ Deleted job: ${jobId}`, 'green');
          deleted++;
        }
      }
    }
    
    if (deleted > 0) {
      log(`\n${colors.green}Deleted ${deleted} jobs${colors.reset}`);
    }
  }
  
  if (!jobsOnly) {
    let filesDeleted = 0;
    
    if (fs.existsSync(storage.cacheTts)) {
      filesDeleted = emptyDirectory(storage.cacheTts);
      if (filesDeleted > 0) {
        log(`✓ Cleaned TTS cache: ${filesDeleted} files`, 'green');
      }
    }
    
    if (fs.existsSync(storage.cacheAssets)) {
      filesDeleted = emptyDirectory(storage.cacheAssets);
      if (filesDeleted > 0) {
        log(`✓ Cleaned asset cache: ${filesDeleted} files`, 'green');
      }
    }
  }
  
  log(`\n${colors.green}${colors.bold}✓ Cleanup complete!${colors.reset}\n`);
  
  // Ensure all directories exist
  log(`${colors.bold}Ensuring storage directories exist...${colors.reset}`);
  ensureDirectoryExists(storage.jobs);
  ensureDirectoryExists(storage.cacheTts);
  ensureDirectoryExists(storage.cacheAssets);
  ensureDirectoryExists(storage.exports);
  log('');
  
  showStatus();
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--help') || args.includes('-h')) {
    showHelp();
    return;
  }
  
  if (args.includes('--status')) {
    showStatus();
    return;
  }
  
  const options = {
    all: args.includes('--all'),
    jobsOnly: args.includes('--jobs-only'),
    cacheOnly: args.includes('--cache-only'),
    status: args.includes('--status'),
  };
  
  try {
    await cleanup(options);
  } catch (err) {
    log(`\n${colors.red}${colors.bold}Error during cleanup:${colors.reset}`, 'red');
    log(err.message, 'red');
    process.exit(1);
  }
}

main();
