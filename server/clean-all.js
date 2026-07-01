#!/usr/bin/env node

/**
 * Complete Storage Cleanup Script
 * 
 * This script removes ALL cached data, jobs, exports, and regenerates
 * storage directories. Use this for a fresh start.
 * 
 * Usage:
 *   node clean-all.js              # Interactive mode with confirmation
 *   node clean-all.js --force      # Skip confirmation (use in scripts)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');

// Import config to get storage paths
const config = require('./src/config');

const STORAGE_ROOT = path.resolve(__dirname, 'storage');

const DIRECTORIES = [
  { path: config.storage.jobs, name: 'Jobs' },
  { path: config.storage.cache.tts, name: 'TTS Cache' },
  { path: config.storage.cache.assets, name: 'Asset Cache' },
  { path: config.storage.exports, name: 'Exports' },
  { path: path.join(STORAGE_ROOT, 'cache'), name: 'Cache Root' },
];

// ANSI color codes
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

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getDirectorySize(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return 0;
    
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

function deleteRecursive(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return true;
    
    const files = fs.readdirSync(dirPath);
    
    for (const file of files) {
      const curPath = path.join(dirPath, file);
      if (fs.lstatSync(curPath).isDirectory()) {
        deleteRecursive(curPath);
      } else {
        fs.unlinkSync(curPath);
      }
    }
    
    // Don't delete the directory itself, just empty it
    return true;
  } catch (err) {
    log(`  ✗ Error: ${err.message}`, 'red');
    return false;
  }
}

function ensureDirectoryExists(dirPath, dirName) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
      log(`  ✓ Created: ${dirName}`, 'green');
      return true;
    }
    return false;
  } catch (err) {
    log(`  ✗ Error creating ${dirName}: ${err.message}`, 'red');
    return false;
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

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  
  log(`\n${colors.bold}=== Complete Storage Cleanup ===${colors.reset}\n`);
  
  // Calculate total size
  let totalSize = 0;
  log('Analyzing storage usage:\n');
  
  for (const dir of DIRECTORIES) {
    const size = getDirectorySize(dir.path);
    totalSize += size;
    const sizeStr = formatBytes(size).padStart(10);
    const exists = fs.existsSync(dir.path);
    
    if (exists) {
      log(`  ${dir.name.padEnd(20)}: ${sizeStr}`, size > 0 ? 'yellow' : 'blue');
    } else {
      log(`  ${dir.name.padEnd(20)}: (not found)`, 'blue');
    }
  }
  
  log(`\n  ${'TOTAL'.padEnd(20)}: ${formatBytes(totalSize).padStart(10)}`, 'bold');
  
  if (totalSize === 0) {
    log(`\n${colors.green}Storage is already clean!${colors.reset}\n`);
    
    // Ensure all directories exist
    log('Ensuring all directories exist:\n');
    for (const dir of DIRECTORIES) {
      ensureDirectoryExists(dir.path, dir.name);
    }
    
    log(`\n${colors.green}${colors.bold}✓ All directories ready${colors.reset}\n`);
    return;
  }
  
  log(`\n${colors.bold}${colors.red}WARNING: This will DELETE ALL:${colors.reset}`);
  log('  • All job directories and generated videos');
  log('  • All cached TTS audio files');
  log('  • All downloaded images and videos');
  log('  • All exported final videos');
  log(`\n${colors.bold}This operation is IRREVERSIBLE!${colors.reset}\n`);
  
  // Confirm unless --force
  if (!force) {
    const confirmed = await confirm('Are you sure you want to continue?');
    
    if (!confirmed) {
      log(`${colors.yellow}Cleanup cancelled.${colors.reset}\n`);
      return;
    }
  } else {
    log('Running in FORCE mode (skipping confirmation)\n');
  }
  
  // Perform cleanup
  log(`${colors.bold}Deleting all storage...${colors.reset}\n`);
  
  let success = true;
  for (const dir of DIRECTORIES) {
    if (fs.existsSync(dir.path)) {
      log(`Cleaning ${dir.name}...`);
      if (deleteRecursive(dir.path)) {
        log(`  ✓ Cleaned: ${dir.name}`, 'green');
      } else {
        success = false;
      }
    }
  }
  
  if (!success) {
    log(`\n${colors.red}Some errors occurred during cleanup${colors.reset}\n`);
  }
  
  // Recreate directories
  log(`\n${colors.bold}Recreating storage directories...${colors.reset}\n`);
  
  for (const dir of DIRECTORIES) {
    ensureDirectoryExists(dir.path, dir.name);
  }
  
  // Verify cleanup
  log(`\n${colors.bold}Verifying cleanup...${colors.reset}\n`);
  
  let finalSize = 0;
  for (const dir of DIRECTORIES) {
    const size = getDirectorySize(dir.path);
    finalSize += size;
    const sizeStr = formatBytes(size).padStart(10);
    log(`  ${dir.name.padEnd(20)}: ${sizeStr}`, 'blue');
  }
  
  log(`\n  ${'FINAL TOTAL'.padEnd(20)}: ${formatBytes(finalSize).padStart(10)}`, 'bold');
  
  if (finalSize === 0) {
    log(`\n${colors.green}${colors.bold}✓ Storage cleanup complete!${colors.reset}`);
    log(`${colors.green}All directories are empty and ready for new jobs.${colors.reset}\n`);
  } else {
    log(`\n${colors.yellow}Warning: ${formatBytes(finalSize)} remaining${colors.reset}\n`);
  }
}

// Run
main().catch(err => {
  log(`\n${colors.red}${colors.bold}Error:${colors.reset}`, 'red');
  log(err.message, 'red');
  process.exit(1);
});
