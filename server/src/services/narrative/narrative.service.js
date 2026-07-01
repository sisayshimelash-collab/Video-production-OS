'use strict';

/**
 * Narrative Intelligence Service
 * 
 * Analyzes complete script structure before scene processing.
 * Provides context for intelligent scene-level decisions.
 * 
 * This service runs ONCE per job to understand:
 * - Narrative arc (introduction → climax → resolution)
 * - Main themes and sub-themes
 * - Recurring entities
 * - Documentary tone
 * - Emotional flow
 */

/**
 * Analyzes narrative structure and assigns each scene a position in the story arc.
 * 
 * @param {string} fullScript - Complete script text
 * @param {Object[]} scenes - Array of scene objects
 * @returns {Object[]} Narrative structure data per scene
 */
function analyzeNarrativeStructure(fullScript, scenes) {
  const sceneCount = scenes.length;
  
  return scenes.map((scene, index) => {
    const position = sceneCount > 1 ? index / (sceneCount - 1) : 0.5; // 0.0 to 1.0
    
    // Classify narrative phase based on position
    // Classic three-act structure adapted for documentaries
    let phase;
    if (position < 0.15) {
      phase = 'introduction';
    } else if (position < 0.4) {
      phase = 'rising_action';
    } else if (position < 0.65) {
      phase = 'climax';
    } else if (position < 0.85) {
      phase = 'falling_action';
    } else {
      phase = 'resolution';
    }
    
    return {
      sceneIndex: index,
      narrativePosition: position,
      narrativePhase: phase
    };
  });
}

/**
 * Extracts main themes, sub-themes, recurring entities, and documentary tone
 * from the complete script using Gemini AI.
 * 
 * @param {string} fullScript - Complete script text
 * @param {string} apiKey - Gemini API key
 * @param {Object} log - Logger instance
 * @returns {Promise<Object>} Theme analysis result
 */
async function extractMainThemes(fullScript, apiKey, log) {
  // Default fallback if Gemini unavailable
  const fallback = {
    mainTheme: "Documentary narrative",
    subThemes: ["General content", "Informative presentation"],
    recurringEntities: [],
    documentaryTone: "dark_cinematic",
    niche: "general"
  };

  if (!apiKey || apiKey.trim() === '') {
    log.info('No Gemini key — using default theme analysis');
    return fallback;
  }

  try {
    let GoogleGenAI;
    try {
      ({ GoogleGenAI } = require('@google/genai'));
    } catch {
      log.warn('@google/genai not available — using default theme analysis');
      return fallback;
    }

    const ai = new GoogleGenAI({ apiKey });
    
    // Use first 5000 chars to save tokens
    const scriptSample = fullScript.slice(0, 5000);
    
    const prompt = `Analyze this documentary script and extract key narrative elements.

Script:
"""
${scriptSample}
${fullScript.length > 5000 ? '\n[...script continues...]' : ''}
"""

Provide a structured analysis with:
1. Main theme (one concise sentence describing the core story)
2. Sub-themes (2-3 key topics or recurring ideas)
3. Recurring entities (people, places, organizations mentioned multiple times - list 3-5 most important)
4. Documentary tone (choose ONE that best fits):
   - "dark_cinematic" → Serious, dramatic, Netflix-style
   - "bright_educational" → Upbeat, informative, YouTube explainer style
   - "inspirational" → Motivational, uplifting, heroic journey
   - "investigative" → Analytical, fact-focused, journalistic
5. Content niche (choose ONE):
   - "sports", "history", "science", "technology", "business", "psychology", 
   - "nature", "art", "motivation", "general"

Respond with ONLY valid JSON (no markdown, no code fences):
{
  "mainTheme": "One sentence describing the core narrative",
  "subThemes": ["Topic 1", "Topic 2"],
  "recurringEntities": ["Entity 1", "Entity 2", "Entity 3"],
  "documentaryTone": "dark_cinematic",
  "niche": "sports"
}`;

    log.info({ scriptLength: fullScript.length }, 'Extracting themes via Gemini');

    // Model fallback chain
    const MODELS = ['gemini-2.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-2.0-flash'];
    
    let response;
    let lastErr;

    for (const model of MODELS) {
      try {
        const timeout = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Theme extraction timed out')), 30000)
        );
        response = await Promise.race([
          ai.models.generateContent({ model, contents: prompt }),
          timeout,
        ]);
        break; // Success
      } catch (err) {
        lastErr = err;
        const msg = err.message || '';
        const is429 = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
        if (is429) {
          log.info({ model }, `Theme extraction: ${model} quota exceeded, trying next`);
          continue;
        }
        // For other errors, try next model
        log.warn({ model, error: msg.slice(0, 100) }, 'Theme extraction failed, trying next model');
      }
    }

    if (!response) {
      log.warn('All models failed for theme extraction — using defaults');
      return fallback;
    }

    const raw = (response.text || '')
      .replace(/```(?:json)?\s*/gi, '')
      .replace(/```\s*/g, '')
      .trim();

    const start = raw.indexOf('{');
    const end   = raw.lastIndexOf('}');
    if (start === -1 || end === -1) {
      throw new Error('No JSON object in response');
    }

    const parsed = JSON.parse(raw.slice(start, end + 1));
    
    // Validate and sanitize
    const result = {
      mainTheme: String(parsed.mainTheme || fallback.mainTheme).slice(0, 200),
      subThemes: Array.isArray(parsed.subThemes) 
        ? parsed.subThemes.slice(0, 3).map(t => String(t).slice(0, 100))
        : fallback.subThemes,
      recurringEntities: Array.isArray(parsed.recurringEntities)
        ? parsed.recurringEntities.slice(0, 5).map(e => String(e).slice(0, 100))
        : fallback.recurringEntities,
      documentaryTone: ['dark_cinematic', 'bright_educational', 'inspirational', 'investigative'].includes(parsed.documentaryTone)
        ? parsed.documentaryTone
        : fallback.documentaryTone,
      niche: ['sports', 'history', 'science', 'technology', 'business', 'psychology', 'nature', 'art', 'motivation', 'general'].includes(parsed.niche)
        ? parsed.niche
        : fallback.niche
    };

    log.info({ 
      mainTheme: result.mainTheme,
      tone: result.documentaryTone,
      niche: result.niche
    }, 'Theme extraction successful');

    return result;

  } catch (err) {
    log.warn({ err: err.message }, 'Theme extraction failed — using defaults');
    return fallback;
  }
}

/**
 * Analyzes emotional intensity of each scene based on content and keywords.
 * 
 * @param {Object[]} scenes - Array of scene objects
 * @returns {Object[]} Emotional intensity data per scene
 */
function analyzeEmotionalFlow(scenes) {
  return scenes.map((scene, index) => {
    const text = scene.text.toLowerCase();
    
    let intensity = 0.5; // Neutral baseline
    
    // High intensity triggers (triumph, victory, achievement)
    const triumphKeywords = [
      'breakthrough', 'victory', 'triumph', 'achieved', 'won', 'champion',
      'historic', 'legendary', 'greatest', 'record', 'incredible',
      'stunning', 'amazing', 'extraordinary', 'phenomenal'
    ];
    const triumphMatches = triumphKeywords.filter(kw => text.includes(kw)).length;
    if (triumphMatches > 0) {
      intensity = Math.min(0.9, 0.6 + (triumphMatches * 0.1));
    }
    
    // Crisis/tragedy triggers
    const crisisKeywords = [
      'crisis', 'failed', 'lost', 'collapsed', 'tragedy', 'disaster',
      'devastating', 'catastrophic', 'terrible', 'horrific', 'nightmare'
    ];
    const crisisMatches = crisisKeywords.filter(kw => text.includes(kw)).length;
    if (crisisMatches > 0) {
      intensity = Math.min(0.9, 0.6 + (crisisMatches * 0.1));
    }
    
    // Building tension triggers
    const tensionKeywords = [
      'challenge', 'struggle', 'difficult', 'obstacle', 'pressure',
      'intense', 'critical', 'crucial', 'pivotal', 'decisive'
    ];
    const tensionMatches = tensionKeywords.filter(kw => text.includes(kw)).length;
    if (tensionMatches > 0 && intensity < 0.7) {
      intensity = Math.min(0.7, 0.5 + (tensionMatches * 0.1));
    }
    
    // Reflective/calm triggers
    const calmKeywords = [
      'reflect', 'remember', 'consider', 'think', 'peaceful', 'quiet',
      'gentle', 'calm', 'serene', 'meditative', 'contemplative'
    ];
    const calmMatches = calmKeywords.filter(kw => text.includes(kw)).length;
    if (calmMatches > 0 && intensity === 0.5) {
      intensity = 0.3;
    }
    
    return {
      sceneIndex: index,
      emotionalIntensity: intensity
    };
  });
}

/**
 * Performs complete narrative analysis on a script and its scenes.
 * This is the main entry point called from the pipeline.
 * 
 * @param {string} fullScript - Complete script text
 * @param {Object[]} scenes - Array of scene objects
 * @param {string} apiKey - Gemini API key (optional)
 * @param {Object} log - Logger instance
 * @returns {Promise<Object>} Complete narrative context
 */
async function analyzeNarrative(fullScript, scenes, apiKey, log) {
  log.info({ sceneCount: scenes.length }, '🧠 Starting narrative intelligence analysis');
  
  const startTime = Date.now();
  
  // Run all analyses
  const structure = analyzeNarrativeStructure(fullScript, scenes);
  const themes = await extractMainThemes(fullScript, apiKey, log);
  const emotionalFlow = analyzeEmotionalFlow(scenes);
  
  const duration = Date.now() - startTime;
  
  // Calculate distribution of narrative phases
  const phaseDistribution = structure.reduce((acc, s) => {
    acc[s.narrativePhase] = (acc[s.narrativePhase] || 0) + 1;
    return acc;
  }, {});
  
  log.info({
    duration,
    phaseDistribution,
    mainTheme: themes.mainTheme,
    tone: themes.documentaryTone,
    niche: themes.niche,
    avgEmotionalIntensity: (emotionalFlow.reduce((sum, e) => sum + e.emotionalIntensity, 0) / emotionalFlow.length).toFixed(2)
  }, '✅ Narrative intelligence analysis complete');
  
  return {
    structure,
    themes,
    emotionalFlow
  };
}

module.exports = {
  analyzeNarrative,
  analyzeNarrativeStructure,
  extractMainThemes,
  analyzeEmotionalFlow
};
