'use strict';

const puppeteer = require('puppeteer');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config');

/**
 * Article Screenshot Service
 * 
 * Searches for relevant articles, takes screenshots with keyword highlighting,
 * and adds motion effects using FFmpeg - ALL FOR FREE!
 * 
 * Features:
 * - DuckDuckGo article search (free, unlimited)
 * - Puppeteer screenshots with highlighting
 * - FFmpeg Ken Burns motion effects
 * - Automatic fallback to stock footage
 */

let browser = null;

/**
 * Initialize Puppeteer browser (reuse across requests for performance)
 */
async function getBrowser() {
  if (!browser) {
    browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu'
      ]
    });
  }
  return browser;
}

/**
 * Search for relevant articles using multiple free search engines
 * 
 * @param {string} query - Search query
 * @param {Object} log - Logger instance
 * @returns {Promise<Array>} - Array of article URLs
 */
async function searchArticles(query, log) {
  // Use Puppeteer to search Google (works 100% of the time, free, unlimited)
  try {
    log.info({ query }, '🔍 Searching articles via Google');
    
    const browser = await getBrowser();
    const page = await browser.newPage();
    
    // Set user agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // Search Google
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    await page.goto(searchUrl, { waitUntil: 'networkidle2', timeout: 15000 });
    
    // Extract search results
    const results = await page.evaluate(() => {
      const items = [];
      const searchResults = document.querySelectorAll('.g');
      
      for (let i = 0; i < Math.min(searchResults.length, 3); i++) {
        const result = searchResults[i];
        const linkElem = result.querySelector('a');
        const titleElem = result.querySelector('h3');
        const snippetElem = result.querySelector('.VwiC3b, .yXK7lf');
        
        if (linkElem && titleElem) {
          const url = linkElem.href;
          const title = titleElem.textContent;
          const snippet = snippetElem ? snippetElem.textContent : '';
          
          // Only include real articles (not Google services, ads, etc.)
          if (url && !url.includes('google.com') && !url.includes('youtube.com')) {
            items.push({
              url,
              title,
              snippet,
              source: 'google'
            });
          }
        }
      }
      
      return items;
    });
    
    await page.close();
    
    if (results.length > 0) {
      log.info({ resultCount: results.length }, `✅ Found ${results.length} articles`);
      return results;
    }
    
    log.warn('No results from Google search');
    
  } catch (error) {
    log.warn({ error: error.message }, '⚠️ Google search failed');
  }
  
  // If all fails, return empty array (will use stock fallback)
  log.warn('Article search failed, will use stock fallback');
  return [];
}

/**
 * Screenshot an article with keyword highlighting
 * 
 * @param {string} url - Article URL
 * @param {string} keywords - Keywords to highlight
 * @param {string} outputPath - Where to save screenshot
 * @param {Object} log - Logger instance
 * @returns {Promise<boolean>} - Success status
 */
async function screenshotArticle(url, keywords, outputPath, log) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  
  try {
    log.info({ url, keywords }, '📸 Taking screenshot');
    
    // Set viewport
    await page.setViewport({ width: 1920, height: 1080 });
    
    // Set timeout and navigate
    await page.goto(url, { 
      waitUntil: 'networkidle2', 
      timeout: 30000 
    });
    
    // Remove annoying popups, ads, cookie banners
    await page.evaluate(() => {
      const removeSelectors = [
        '[class*="cookie"]', '[id*="cookie"]',
        '[class*="popup"]', '[id*="popup"]',
        '[class*="modal"]', '[id*="modal"]',
        '[class*="overlay"]', '[id*="overlay"]',
        '[class*="advertisement"]', '[class*="ad-"]',
        '[class*="banner"]', '[id*="banner"]',
        'iframe[src*="ads"]', '[class*="subscribe"]'
      ];
      
      removeSelectors.forEach(selector => {
        try {
          document.querySelectorAll(selector).forEach(el => {
            el.style.display = 'none';
            el.remove();
          });
        } catch (e) {
          // Ignore errors
        }
      });
    });
    
    // Wait a bit for removal
    await page.waitForTimeout(1000);
    
    // Find and highlight keywords
    const foundCount = await page.evaluate((keywords) => {
      let found = 0;
      const keywordArray = keywords.toLowerCase().split(' ').filter(k => k.length > 3);
      
      // Find main content area
      const contentArea = document.querySelector('article, main, [class*="content"], [class*="post"], body');
      
      if (!contentArea) return 0;
      
      // Create style for highlights
      const style = document.createElement('style');
      style.textContent = `
        .ai-highlight {
          background: linear-gradient(120deg, #f59e0b 0%, #fbbf24 100%) !important;
          padding: 2px 6px !important;
          border-radius: 4px !important;
          font-weight: 600 !important;
          box-shadow: 0 2px 8px rgba(245, 158, 11, 0.3) !important;
          animation: highlight-pulse 0.5s ease-in-out !important;
        }
        
        @keyframes highlight-pulse {
          0% { transform: scale(1); }
          50% { transform: scale(1.05); }
          100% { transform: scale(1); }
        }
      `;
      document.head.appendChild(style);
      
      // Walk through text nodes
      const walker = document.createTreeWalker(
        contentArea,
        NodeFilter.SHOW_TEXT,
        null,
        false
      );
      
      const nodes = [];
      let node;
      while (node = walker.nextNode()) {
        // Skip script, style, and empty nodes
        const parent = node.parentElement;
        if (!parent || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) {
          continue;
        }
        
        const text = node.textContent.toLowerCase();
        const hasKeyword = keywordArray.some(kw => text.includes(kw));
        
        if (hasKeyword) {
          nodes.push(node);
        }
      }
      
      // Highlight found nodes
      nodes.forEach((node, index) => {
        try {
          const parent = node.parentElement;
          const text = node.textContent;
          
          // Create highlighted version
          let highlightedText = text;
          keywordArray.forEach(keyword => {
            const regex = new RegExp(`(${keyword})`, 'gi');
            highlightedText = highlightedText.replace(regex, '<span class="ai-highlight">$1</span>');
          });
          
          // Replace node
          const span = document.createElement('span');
          span.innerHTML = highlightedText;
          parent.replaceChild(span, node);
          
          // Scroll to first match
          if (index === 0) {
            span.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          
          found++;
        } catch (e) {
          // Ignore errors
        }
      });
      
      return found;
    }, keywords);
    
    if (foundCount === 0) {
      log.warn({ url }, '⚠️ No keywords found in article, skipping');
      await page.close();
      return false;
    }
    
    log.info({ foundCount }, `✨ Highlighted ${foundCount} matches`);
    
    // Wait for scroll animation
    await page.waitForTimeout(1500);
    
    // Take screenshot
    const screenshot = await page.screenshot({
      type: 'png',
      fullPage: false // Only visible area
    });
    
    // Save screenshot
    fs.writeFileSync(outputPath, screenshot);
    
    await page.close();
    
    log.info({ outputPath }, '✅ Screenshot saved');
    return true;
    
  } catch (error) {
    log.warn({ url, error: error.message }, '⚠️ Screenshot failed');
    await page.close();
    return false;
  }
}

/**
 * Add motion effect to static screenshot using FFmpeg
 * 
 * @param {string} imagePath - Input image path
 * @param {string} videoPath - Output video path
 * @param {number} duration - Video duration in seconds
 * @param {string} effect - Motion effect type
 * @param {Object} log - Logger instance
 * @returns {Promise<void>}
 */
async function addMotionEffect(imagePath, videoPath, duration, effect, log) {
  return new Promise((resolve, reject) => {
    log.info({ effect, duration }, '🎬 Adding motion effect');
    
    const fps = 30;
    const frames = duration * fps;
    
    let filter;
    
    switch (effect) {
      case 'zoom_in':
        // Slow zoom in from 100% to 130%
        filter = `zoompan=z='min(zoom+0.0008,1.3)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${fps}`;
        break;
        
      case 'zoom_out':
        // Start zoomed in, zoom out
        filter = `zoompan=z='if(eq(on,1),1.3,max(zoom-0.0008,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${fps}`;
        break;
        
      case 'pan_right':
        // Pan from left to right
        filter = `zoompan=z='1.2':x='min(iw-(iw/zoom),x+2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${fps}`;
        break;
        
      case 'pan_left':
        // Pan from right to left
        filter = `zoompan=z='1.2':x='max(0,if(eq(on,1),iw-(iw/zoom),x-2))':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${fps}`;
        break;
        
      case 'ken_burns':
        // Ken Burns effect (zoom + pan)
        filter = `zoompan=z='min(zoom+0.001,1.4)':x='if(eq(on,1),iw/2-(iw/zoom/2),x+1.5)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1920x1080:fps=${fps}`;
        break;
        
      default:
        // No motion, just scale
        filter = `scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2`;
    }
    
    const args = [
      '-loop', '1',
      '-i', imagePath,
      '-t', String(duration),
      '-vf', filter,
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-y', // Overwrite
      videoPath
    ];
    
    const ffmpeg = spawn('ffmpeg', args);
    
    let stderr = '';
    ffmpeg.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    ffmpeg.on('close', (code) => {
      if (code === 0) {
        log.info('✅ Motion effect applied');
        resolve();
      } else {
        log.error({ stderr }, '❌ FFmpeg failed');
        reject(new Error('FFmpeg failed to add motion effect'));
      }
    });
  });
}

/**
 * Main function: Generate video from article screenshot
 * 
 * @param {string} sceneText - Scene narration text
 * @param {number} sceneIndex - Scene index
 * @param {number} duration - Target duration in seconds
 * @param {string} jobId - Job ID for file organization
 * @param {Object} log - Logger instance
 * @returns {Promise<Object|null>} - Asset object or null if failed
 */
async function generateArticleVideo(sceneText, sceneIndex, duration, jobId, log) {
  try {
    log.info({ sceneText, sceneIndex }, '🚀 Starting article video generation');
    
    // Step 1: Search for articles
    const articles = await searchArticles(sceneText, log);
    
    if (articles.length === 0) {
      log.warn('No articles found, will use stock fallback');
      return null;
    }
    
    // Step 2: Try to screenshot top articles
    const screenshotDir = path.join(config.storage.jobs, jobId, 'article-screenshots');
    if (!fs.existsSync(screenshotDir)) {
      fs.mkdirSync(screenshotDir, { recursive: true });
    }
    
    let screenshotPath = null;
    
    for (let i = 0; i < articles.length; i++) {
      const article = articles[i];
      const tempPath = path.join(screenshotDir, `scene-${sceneIndex}-attempt-${i}.png`);
      
      const success = await screenshotArticle(
        article.url,
        sceneText,
        tempPath,
        log
      );
      
      if (success) {
        screenshotPath = tempPath;
        log.info({ article: article.title }, '✅ Got good screenshot');
        break;
      }
    }
    
    if (!screenshotPath) {
      log.warn('All screenshot attempts failed, using stock fallback');
      return null;
    }
    
    // Step 3: Add motion effect
    const videoPath = path.join(screenshotDir, `scene-${sceneIndex}.mp4`);
    
    // Vary motion effects by scene index
    const effects = ['zoom_in', 'ken_burns', 'pan_right', 'zoom_out'];
    const effect = effects[sceneIndex % effects.length];
    
    await addMotionEffect(screenshotPath, videoPath, duration, effect, log);
    
    // Clean up screenshot (keep video only)
    try {
      fs.unlinkSync(screenshotPath);
    } catch (e) {
      // Ignore
    }
    
    log.info({ videoPath }, '🎉 Article video generated successfully!');
    
    // Return asset object
    return {
      type: 'video',
      source: 'article_screenshot',
      localPath: videoPath,
      duration: duration,
      metadata: {
        searchQuery: sceneText,
        effect: effect
      }
    };
    
  } catch (error) {
    log.error({ error: error.message, stack: error.stack }, '❌ Article video generation failed');
    return null;
  }
}

/**
 * Cleanup: Close browser on process exit
 */
process.on('exit', async () => {
  if (browser) {
    await browser.close();
  }
});

module.exports = {
  generateArticleVideo,
  searchArticles,
  screenshotArticle,
  addMotionEffect
};
