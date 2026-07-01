"use strict";

/**
 * Entity Detector Service
 *
 * Analyzes scene narration to identify real, notable entities (people, organizations,
 * places, landmarks, historical events) using Gemini AI. This service powers the
 * Wikimedia Commons integration by distinguishing named entities from generic concepts.
 *
 * The detector emphasizes precision over recall - only returning entities likely to
 * have actual images on Wikimedia Commons (90%+ accuracy target).
 *
 * Entity Types:
 *   - person: Real individuals (athletes, celebrities, historical figures)
 *   - organization: Teams, clubs, companies, institutions
 *   - place: Specific locations (stadiums, cities, landmarks)
 *   - event: Named historical events, tournaments
 *
 * @module entity-detector.service
 */

// Placeholder implementation - will be completed in task 3
module.exports = {
  detectEntities,
  batchDetectEntities,
  buildEntityDetectionPrompt,
};

/**
 * Builds a prompt for Gemini Flash API to detect named entities in scene narration.
 *
 * The prompt emphasizes PRECISION over recall - only returning entities that are:
 * - Real, notable entities (proper nouns) likely to have Wikimedia Commons images
 * - Distinguished from generic common nouns
 * - Classified by type (person, organization, place, event)
 *
 * @param {string} narration - Scene narration text to analyze
 * @param {string} context - First 500 characters of full script for disambiguation
 * @returns {string} Formatted prompt for Gemini API
 *
 * @example
 * const prompt = buildEntityDetectionPrompt(
 *   "Lionel Messi scored his first goal for Barcelona at Camp Nou",
 *   "This documentary explores the career of Lionel Messi..."
 * );
 */
function buildEntityDetectionPrompt(narration, context = "") {
  // Truncate context to first 500 characters as specified in design
  const truncatedContext = context.slice(0, 500);

  return `You are a named entity recognition system for video content production (any niche: documentary, business, history, psychology, motivation, sports, nature, etc.).

Your task: Identify ONLY real, notable entities (proper nouns) that are likely to have actual photographs on Wikimedia Commons.

Entity Types:
- PERSON: Real individuals (historical figures, scientists, artists, leaders, celebrities, athletes, activists, writers, philosophers)
- ORGANIZATION: Companies, institutions, governments, universities, NGOs, teams, clubs, agencies, foundations
- PLACE: Specific locations (cities, landmarks, buildings, countries, monuments, natural sites, historical locations, venues)
- EVENT: Named historical events, scientific discoveries, wars, revolutions, conferences, competitions, ceremonies, discoveries

CRITICAL RULES - PRECISION OVER RECALL:
1. Only return entities that are SPECIFIC and NOTABLE
   ✓ GOOD: "Marie Curie", "Great Wall of China", "World War II", "Tesla Inc.", "Galileo Galilei", "France", "United Nations"
   ✗ BAD: "a scientist", "the building", "a conflict", "the company"

2. Distinguish proper nouns from common nouns - GET EVERY PROPER NOUN
   ✓ GOOD: "France" (place), "Marie Curie" (person), "Einstein" (person), "MIT" (organization)
   ✗ BAD: "the country", "the scientist" (generic references)

3. Consider likelihood of Wikimedia Commons coverage - MOST NOTABLE ENTITIES HAVE COVERAGE
   ✓ GOOD: Famous historical figures, landmarks, institutions, major events, well-known people, recognized places
   ✗ BAD: Obscure local figures, minor events, very recent unknowns

4. Avoid abstract concepts and generic descriptions
   ✓ GOOD: "Eiffel Tower", "World War II", "United Nations", "Renaissance", "Industrial Revolution"
   ✗ BAD: "modern innovation", "global change", "historical progress"

5. Focus on entities likely to need visual representation
   ✓ GOOD: Physical places, visible people, recognizable organizations, famous landmarks
   ✗ BAD: Abstract ideas, emotions, generic categories

EXAMPLES OF GOOD vs BAD DETECTION (Multi-niche):

Good Detection (History):
Scene: "Napoleon Bonaparte led the French armies during the Napoleonic Wars, changing European history forever."
Entities: [
  {"name": "Napoleon Bonaparte", "type": "person", "confidence": 0.95},
  {"name": "France", "type": "place", "confidence": 0.90},
  {"name": "Napoleonic Wars", "type": "event", "confidence": 0.95}
]

Good Detection (Psychology/Biography):
Scene: "Sigmund Freud founded psychoanalysis in Vienna and revolutionized our understanding of the human mind."
Entities: [
  {"name": "Sigmund Freud", "type": "person", "confidence": 0.95},
  {"name": "Vienna", "type": "place", "confidence": 0.85},
  {"name": "psychoanalysis", "type": "event", "confidence": 0.70}
]

Good Detection (Science):
Scene: "Marie Curie conducted groundbreaking research on radioactivity at the Sorbonne in Paris."
Entities: [
  {"name": "Marie Curie", "type": "person", "confidence": 0.95},
  {"name": "Sorbonne", "type": "organization", "confidence": 0.90},
  {"name": "Paris", "type": "place", "confidence": 0.85}
]

Good Detection (Business):
Scene: "Steve Jobs founded Apple Computer in Silicon Valley and transformed technology forever."
Entities: [
  {"name": "Steve Jobs", "type": "person", "confidence": 0.95},
  {"name": "Apple", "type": "organization", "confidence": 0.95},
  {"name": "Silicon Valley", "type": "place", "confidence": 0.85}
]

Good Detection (Nature/Documentary):
Scene: "The Amazon Rainforest spans across Brazil and Peru, containing incredible biodiversity."
Entities: [
  {"name": "Amazon Rainforest", "type": "place", "confidence": 0.95},
  {"name": "Brazil", "type": "place", "confidence": 0.90},
  {"name": "Peru", "type": "place", "confidence": 0.90}
]

Good Detection (Motivation):
Scene: "Nelson Mandela fought against apartheid in South Africa, becoming a symbol of freedom."
Entities: [
  {"name": "Nelson Mandela", "type": "person", "confidence": 0.95},
  {"name": "South Africa", "type": "place", "confidence": 0.90},
  {"name": "apartheid", "type": "event", "confidence": 0.75}
]

Bad Detection (too generic):
Scene: "The person walked through the building during the historical period."
Entities: [] // No proper nouns - all generic references

Good Detection (Sports - works for any sport):
Scene: "Michael Jordan revolutionized basketball while playing for the Chicago Bulls."
Entities: [
  {"name": "Michael Jordan", "type": "person", "confidence": 0.95},
  {"name": "Chicago Bulls", "type": "organization", "confidence": 0.95}
]

Scene Narration to Analyze:
"""
${narration}
"""

Additional Context (for disambiguation):
"""
${truncatedContext}
"""

RESPONSE FORMAT:
Respond with a JSON array ONLY. No explanations, no markdown code blocks, just the raw JSON array.

Each entity object must have exactly these fields:
- "name": The exact proper noun as it appears in context
- "type": One of "person", "organization", "place", or "event"
- "confidence": A number between 0.0 and 1.0 (use 0.9+ for obvious entities, 0.7-0.9 for less certain)
- "contextSnippet": A brief excerpt (10-20 words) from the narration showing the entity in context

If NO notable entities are found, return an empty array: []

Your response:`;
}

/**
 * Detects named entities in scene narration text.
 *
 * @param {string} narration - Scene narration text
 * @param {Object} context - Additional context (full script, previous scenes)
 * @param {Object} log - Logger instance
 * @returns {Promise<EntityDetectionResult>}
 *
 * @typedef {Object} EntityDetectionResult
 * @property {Entity[]} entities - Array of detected entities
 * @property {number} detectionTimeMs - Time taken for detection
 * @property {boolean} cached - Whether result was from cache
 *
 * @typedef {Object} Entity
 * @property {string} name - Entity name (e.g., "Lionel Messi", "Barcelona")
 * @property {EntityType} type - Entity type
 * @property {number} confidence - Confidence score 0.0 to 1.0
 * @property {string} contextSnippet - Surrounding text for search context
 *
 * @typedef {'person'|'organization'|'place'|'event'} EntityType
 */
async function detectEntities(narration, context, log) {
  const startTime = Date.now();

  // Check cache first (if entityCache is available in context)
  if (context.entityCache) {
    const cached = await context.entityCache.getEntityDetection(narration);
    if (cached) {
      const elapsed = Date.now() - startTime;
      log.info(
        { narration: narration.slice(0, 100), entityCount: cached.length, timeMs: elapsed },
        `✓ ENTITY DETECTION: Found ${cached.length} entities from cache`
      );
      return {
        entities: cached,
        detectionTimeMs: elapsed,
        cached: true,
      };
    }
  }

  // Get Gemini API key from config
  const geminiKey = context.geminiKey || process.env.VPOS_GEMINI_API_KEY || process.env.GEMINI_API_KEY;

  if (!geminiKey || geminiKey.trim() === "") {
    log.warn(
      { narration: narration.slice(0, 100) },
      "⚠️ ENTITY DETECTION: No Gemini API key configured - skipping entity detection"
    );
    return {
      entities: [],
      detectionTimeMs: Date.now() - startTime,
      cached: false,
    };
  }

  try {
    // Import Gemini package
    let GoogleGenAI;
    try {
      ({ GoogleGenAI } = require("@google/genai"));
    } catch (requireErr) {
      log.error(
        { err: requireErr.message, package: "@google/genai" },
        "❌ ENTITY DETECTION: Failed to import @google/genai package - skipping entity detection"
      );
      return {
        entities: [],
        detectionTimeMs: Date.now() - startTime,
        cached: false,
      };
    }

    // Build prompt using context.fullScript
    const fullScript = context.fullScript || "";
    const prompt = buildEntityDetectionPrompt(narration, fullScript);

    log.info(
      { promptLength: prompt.length, narrationLength: narration.length },
      "📊 ENTITY DETECTION: Calling Gemini API for entity detection"
    );

    // Create API instance
    const ai = new GoogleGenAI({ apiKey: geminiKey });

    // Add 60s timeout wrapper (slow networks) - same as gemini.service.js
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Gemini API timeout after 60s")), 60000)
    );

    const apiPromise = ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    const response = await Promise.race([apiPromise, timeoutPromise]);

    const elapsed = Date.now() - startTime;

    log.debug(
      { responseLength: response.text?.length, timeMs: elapsed },
      "Gemini entity detection response received"
    );

    // Parse JSON response
    const entities = parseEntityResponse(response.text, log);

    // Filter entities with confidence < 0.7 (REQ-1.1, REQ-1.2)
    const filtered = entities.filter((entity) => entity.confidence >= 0.7);

    log.info(
      {
        narration: narration.slice(0, 100),
        totalEntities: entities.length,
        filteredEntities: filtered.length,
        entities: filtered.map((e) => `${e.name} (${(e.confidence * 100).toFixed(0)}%)`).join(", "),
        timeMs: elapsed,
      },
      `✓ ENTITY DETECTION: Found ${filtered.length} entities${filtered.length > 0 ? ": " + filtered.map(e => e.name).join(", ") : ""}`
    );

    // Cache results (if entityCache is available) - only cache if we have entities
    if (context.entityCache && filtered.length > 0) {
      await context.entityCache.setEntityDetection(narration, filtered);
    }

    return {
      entities: filtered,
      detectionTimeMs: elapsed,
      cached: false,
    };
  } catch (err) {
    const elapsed = Date.now() - startTime;

    if (err.message.includes("timeout")) {
      log.warn(
        { narration: narration.slice(0, 100), timeMs: elapsed },
        "⚠️ ENTITY DETECTION: Gemini API timeout after 60s - returning empty entities"
      );
    } else {
      log.error(
        {
          err: err.message,
          stack: err.stack?.split("\n").slice(0, 3).join("\n"),
          narration: narration.slice(0, 100),
          errorCode: err.code,
        },
        `❌ ENTITY DETECTION: API call failed - ${err.message}`
      );
    }

    // Return empty entities on failure (graceful degradation - REQ-1.4)
    return {
      entities: [],
      detectionTimeMs: elapsed,
      cached: false,
    };
  }
}

/**
 * Parses Gemini's JSON response into Entity array.
 *
 * @param {string} rawText - Raw response from Gemini
 * @param {Object} log - Logger instance
 * @returns {Entity[]} Array of detected entities
 * @private
 */
function parseEntityResponse(rawText, log) {
  // Clean up markdown code blocks if present
  let cleaned = rawText
    .replace(/```(?:json)?\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  // Find JSON array boundaries
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");

  if (start === -1 || end === -1) {
    log.warn(
      { responseStart: cleaned.slice(0, 100) },
      "❌ ENTITY DETECTION: Response parsing failed - no JSON array found"
    );
    return [];
  }

  try {
    const entities = JSON.parse(cleaned.slice(start, end + 1));

    if (!Array.isArray(entities)) {
      log.warn(
        { responseType: typeof entities },
        "❌ ENTITY DETECTION: Response parsing failed - response was not a JSON array"
      );
      return [];
    }

    // Validate each entity has required fields
    const validated = entities.filter((entity) => {
      return (
        entity.name &&
        typeof entity.name === "string" &&
        entity.type &&
        ["person", "organization", "place", "event"].includes(entity.type) &&
        typeof entity.confidence === "number" &&
        entity.confidence >= 0 &&
        entity.confidence <= 1
      );
    });

    if (validated.length < entities.length) {
      log.warn(
        { total: entities.length, valid: validated.length, invalid: entities.length - validated.length },
        `⚠️ ENTITY DETECTION: Parsed ${validated.length}/${entities.length} entities (some filtered due to invalid structure)`
      );
    }

    return validated;
  } catch (err) {
    log.warn(
      { parseError: err.message, responseStart: cleaned.slice(0, 150) },
      "❌ ENTITY DETECTION: Response parsing failed - JSON parse error"
    );
    return [];
  }
}

/**
 * Builds a batch prompt for detecting entities in multiple scenes at once.
 *
 * @param {Array<{index: number, scene: Object}>} uncachedScenes - Scenes needing detection
 * @param {string} fullScript - Full script for context
 * @returns {string} Formatted batch prompt for Gemini API
 * @private
 */
function buildBatchEntityDetectionPrompt(uncachedScenes, fullScript) {
  const truncatedContext = fullScript.slice(0, 500);

  const sceneTexts = uncachedScenes
    .map(({ index, scene }) => `Scene ${index + 1}:\n"""${scene.text}"""`)
    .join("\n\n");

  return `You are a named entity recognition system for video content production (any niche: documentary, history, psychology, business, motivation, science, nature, sports, etc.).

Your task: Identify ONLY real, notable entities (proper nouns) that are likely to have actual photographs on Wikimedia Commons.

Entity Types:
- PERSON: Real individuals (historical figures, scientists, leaders, artists, activists, celebrities, athletes, philosophers, writers)
- ORGANIZATION: Companies, institutions, governments, universities, NGOs, agencies, teams, foundations
- PLACE: Specific locations (cities, landmarks, buildings, countries, monuments, natural sites, venues, castles, temples)
- EVENT: Named historical events, scientific discoveries, wars, revolutions, conferences, ceremonies, competitions, movements

CRITICAL RULES - PRECISION OVER RECALL:
1. Only return entities that are SPECIFIC and NOTABLE
   ✓ GOOD: "Marie Curie", "Eiffel Tower", "World War II", "NASA", "Tesla Inc.", "Great Wall of China"
   ✗ BAD: "a scientist", "the building", "a conflict", "the company"

2. Distinguish proper nouns from common nouns
   ✓ GOOD: "France" (place), "Marie Curie" (person), "MIT" (organization), "Industrial Revolution" (event)
   ✗ BAD: "the country", "the scientist", "the university" (generic references)

3. Consider likelihood of Wikimedia Commons coverage
   ✓ GOOD: Famous historical figures, landmarks, institutions, major events, well-known places, recognized people
   ✗ BAD: Local unknown figures, generic buildings, very recent unknowns, minor events

4. Avoid abstract concepts and generic descriptions
   ✓ GOOD: "Eiffel Tower", "World War II", "United Nations", "Renaissance", "Statue of Liberty"
   ✗ BAD: "modern architecture", "global conflict", "international cooperation", "human progress"

Additional Context (for disambiguation):
"""
${truncatedContext}
"""

Scenes to Analyze:
${sceneTexts}

RESPONSE FORMAT:
Respond with a JSON array of arrays ONLY. No explanations, no markdown code blocks, just the raw JSON.

The outer array must have exactly ${uncachedScenes.length} elements (one per scene, in order).
Each inner array contains entities for that scene.

Each entity object must have exactly these fields:
- "name": The exact proper noun as it appears in context
- "type": One of "person", "organization", "place", or "event"
- "confidence": A number between 0.0 and 1.0 (use 0.9+ for obvious entities, 0.7-0.9 for less certain)
- "contextSnippet": A brief excerpt (10-20 words) from the narration showing the entity in context

If NO notable entities are found in a scene, use an empty array [] for that scene.

Example response for 2 scenes:
[
  [
    {"name": "Neil Armstrong", "type": "person", "confidence": 0.95, "contextSnippet": "Neil Armstrong walked on the Moon"}
  ],
  []
]

Your response:`;
}

/**
 * Parses Gemini's batch JSON response into array of entity arrays.
 *
 * @param {string} rawText - Raw response from Gemini
 * @param {number} expectedSceneCount - Number of scenes we sent
 * @param {Object} log - Logger instance
 * @returns {Array<Entity[]>} Array of entity arrays (one per scene)
 * @private
 */
function parseBatchEntityResponse(rawText, expectedSceneCount, log) {
  // Clean up markdown code blocks if present
  let cleaned = rawText
    .replace(/```(?:json)?\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  // Find JSON array boundaries
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");

  if (start === -1 || end === -1) {
    log.warn(
      { expectedSceneCount, responseStart: cleaned.slice(0, 100) },
      "❌ ENTITY DETECTION: Batch response parsing failed - no JSON array found"
    );
    return Array(expectedSceneCount).fill([]);
  }

  try {
    const batchResults = JSON.parse(cleaned.slice(start, end + 1));

    if (!Array.isArray(batchResults)) {
      log.warn(
        { expectedSceneCount, responseType: typeof batchResults },
        "❌ ENTITY DETECTION: Batch response parsing failed - response was not a JSON array"
      );
      return Array(expectedSceneCount).fill([]);
    }

    // Ensure we have the expected number of scene results
    if (batchResults.length !== expectedSceneCount) {
      log.warn(
        { expected: expectedSceneCount, received: batchResults.length },
        `⚠️ ENTITY DETECTION: Batch response scene count mismatch (expected ${expectedSceneCount}, got ${batchResults.length})`
      );
      
      // Pad with empty arrays if we got fewer results
      while (batchResults.length < expectedSceneCount) {
        batchResults.push([]);
      }
      
      // Truncate if we got more results
      batchResults.splice(expectedSceneCount);
    }

    // Validate each scene's entity array
    const validatedResults = batchResults.map((sceneEntities, sceneIndex) => {
      if (!Array.isArray(sceneEntities)) {
        log.warn(
          { sceneIndex, responseType: typeof sceneEntities },
          `⚠️ ENTITY DETECTION: Scene ${sceneIndex} result was not an array`
        );
        return [];
      }

      // Validate each entity
      const validated = sceneEntities.filter((entity) => {
        return (
          entity.name &&
          typeof entity.name === "string" &&
          entity.type &&
          ["person", "organization", "place", "event"].includes(entity.type) &&
          typeof entity.confidence === "number" &&
          entity.confidence >= 0 &&
          entity.confidence <= 1
        );
      });

      if (validated.length < sceneEntities.length) {
        log.warn(
          { sceneIndex, total: sceneEntities.length, valid: validated.length },
          `⚠️ ENTITY DETECTION: Scene ${sceneIndex} - ${validated.length}/${sceneEntities.length} entities valid`
        );
      }

      return validated;
    });

    return validatedResults;
  } catch (err) {
    log.warn(
      { parseError: err.message, expectedSceneCount, responseStart: cleaned.slice(0, 150) },
      "❌ ENTITY DETECTION: Batch response parsing failed - JSON parse error"
    );
    return Array(expectedSceneCount).fill([]);
  }
}

/**
 * Detects entities for multiple scenes in a single batch operation.
 * More efficient than calling detectEntities repeatedly.
 *
 * @param {Object[]} scenes - Array of scene objects with text property
 * @param {string} fullScript - Complete script for context
 * @param {Object} log - Logger instance
 * @returns {Promise<Object[]>} Scenes with entityDetection property added
 */
async function batchDetectEntities(scenes, fullScript, log) {
  const startTime = Date.now();

  if (!scenes || scenes.length === 0) {
    log.debug("No scenes to process for batch entity detection");
    return [];
  }

  // Get Gemini API key from environment or config
  const geminiKey = process.env.VPOS_GEMINI_API_KEY || process.env.GEMINI_API_KEY;

  log.info({ sceneCount: scenes.length }, "🔍 ENTITY DETECTION: Starting batch entity detection");

  // Since we don't have entityCache access here (it's created per-job in resource.service),
  // we'll process all scenes with Gemini
  const uncachedScenes = scenes.map((scene, index) => ({ index, scene }));

  if (!geminiKey || geminiKey.trim() === "") {
    log.warn(
      { sceneCount: scenes.length },
      "⚠️ ENTITY DETECTION: No Gemini API key configured - skipping batch entity detection"
    );
    // Return all scenes with empty entities
    return scenes.map((scene) => ({
      ...scene,
      entityDetection: {
        entities: [],
        detectionTimeMs: 0,
        cached: false,
      },
    }));
  }

  try {
    let GoogleGenAI;
    try {
      ({ GoogleGenAI } = require("@google/genai"));
    } catch (requireErr) {
      log.error(
        { err: requireErr.message, package: "@google/genai", sceneCount: scenes.length },
        "❌ ENTITY DETECTION: Failed to import @google/genai package - skipping batch entity detection"
      );
      return scenes.map((scene) => ({
        ...scene,
        entityDetection: {
          entities: [],
          detectionTimeMs: 0,
          cached: false,
        },
      }));
    }

    const batchPrompt = buildBatchEntityDetectionPrompt(uncachedScenes, fullScript);

    log.info(
      { promptLength: batchPrompt.length, sceneCount: uncachedScenes.length },
      "📊 ENTITY DETECTION: Calling Gemini API for batch entity detection"
    );

    // Create API instance
    const ai = new GoogleGenAI({ apiKey: geminiKey });

    // Model fallback chain - try multiple models if one fails
    const modelChain = [
      "gemini-2.5-flash",      // Primary (most capable)
      "gemini-3.1-flash-lite", // Fallback (lighter, more available)
      "gemini-3.5-flash",      // Fallback (alternative)
      "gemini-2.0-flash",      // Fallback (older but reliable)
    ];

    let response;
    let lastError;
    
    for (let modelIndex = 0; modelIndex < modelChain.length; modelIndex++) {
      const model = modelChain[modelIndex];
      
      log.info(
        { model, modelIndex: modelIndex + 1, totalModels: modelChain.length },
        `📊 ENTITY DETECTION: Trying model ${modelIndex + 1}/${modelChain.length}: ${model}`
      );

      // Retry logic with exponential backoff for this model
      const maxRetries = 3;
      let modelSuccess = false;
      
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          // Add 60s timeout wrapper
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Gemini API timeout after 60s")), 60000)
          );

          const apiPromise = ai.models.generateContent({
            model: model,
            contents: batchPrompt,
          });

          response = await Promise.race([apiPromise, timeoutPromise]);
          
          // Success! Log which model worked and break out of both loops
          log.info(
            { model, attempt, totalAttempts: maxRetries },
            `✓ ENTITY DETECTION: Model ${model} succeeded on attempt ${attempt}/${maxRetries}`
          );
          modelSuccess = true;
          break;
        } catch (err) {
          lastError = err;
          const errorMsg = err.message || String(err);
          
          // Check if this is a retryable error (503, timeout, rate limit, etc.)
          const isRetryable = errorMsg.includes("503") || 
                             errorMsg.includes("UNAVAILABLE") || 
                             errorMsg.includes("timeout") ||
                             errorMsg.includes("temporarily") ||
                             errorMsg.includes("429") ||
                             errorMsg.includes("RESOURCE_EXHAUSTED");
          
          // Check if we should try the next model
          const shouldTryNextModel = errorMsg.includes("429") ||  // Rate limited
                                    errorMsg.includes("RESOURCE_EXHAUSTED") || // Overloaded
                                    errorMsg.includes("MODEL_NOT_FOUND") || // Model not available
                                    errorMsg.includes("UNAVAILABLE"); // Service unavailable
          
          if (shouldTryNextModel && modelIndex < modelChain.length - 1) {
            log.warn(
              { model, attempt, error: errorMsg, nextModel: modelChain[modelIndex + 1] },
              `⚠️ ENTITY DETECTION: Model ${model} failed (${errorMsg}) - trying next model`
            );
            break; // Break inner loop to try next model
          }
          
          if (!isRetryable || attempt === maxRetries) {
            // Not retryable or last attempt
            if (modelIndex < modelChain.length - 1) {
              // More models to try
              log.warn(
                { model, error: errorMsg, nextModel: modelChain[modelIndex + 1] },
                `⚠️ ENTITY DETECTION: Model ${model} failed - trying next model: ${modelChain[modelIndex + 1]}`
              );
              break; // Break inner loop to try next model
            } else {
              // Last model failed - throw error
              throw err;
            }
          }
          
          // Calculate backoff delay: 5s, 15s, 30s
          const delayMs = attempt === 1 ? 5000 : attempt === 2 ? 15000 : 30000;
          
          log.warn(
            { model, attempt, maxRetries, delayMs, error: errorMsg },
            `⚠️ ENTITY DETECTION: Model ${model} attempt ${attempt}/${maxRetries} failed - retrying in ${delayMs}ms`
          );
          
          // Wait before retrying
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
      }
      
      if (modelSuccess) {
        break; // Success with this model - exit model loop
      }
    }

    const elapsed = Date.now() - startTime;

    log.debug(
      { responseLength: response.text?.length, timeMs: elapsed },
      "Gemini batch entity detection response received"
    );

    // Parse batch response
    const batchResults = parseBatchEntityResponse(response.text, uncachedScenes.length, log);

    // Map results back to scenes and filter by confidence
    const processedScenes = uncachedScenes.map(({ index, scene }, i) => {
      const entities = batchResults[i] || [];
      const filtered = entities.filter((entity) => entity.confidence >= 0.7);

      log.debug(
        {
          sceneIndex: index,
          totalEntities: entities.length,
          filteredEntities: filtered.length,
          entities: filtered.map((e) => `${e.name} (${(e.confidence * 100).toFixed(0)}%)`).join(", "),
        },
        `Scene ${index} entity detection: ${filtered.length} entities`
      );

      return {
        index,
        scene: {
          ...scene,
          entityDetection: {
            entities: filtered,
            detectionTimeMs: elapsed,
            cached: false,
          },
        },
      };
    });

    // Map results back to scenes in original order
    const resultMap = new Map();
    processedScenes.forEach(({ index, scene }) => resultMap.set(index, scene));

    const finalResults = [];
    for (let i = 0; i < scenes.length; i++) {
      finalResults.push(resultMap.get(i));
    }

    const totalElapsed = Date.now() - startTime;
    const totalEntitiesDetected = finalResults.reduce(
      (sum, scene) => sum + (scene.entityDetection?.entities?.length || 0),
      0
    );
    
    log.info(
      {
        sceneCount: scenes.length,
        detected: processedScenes.length,
        totalEntitiesDetected,
        totalTimeMs: totalElapsed,
        avgPerScene: Math.round(totalElapsed / scenes.length),
      },
      `✓ ENTITY DETECTION: Batch detection complete - ${totalEntitiesDetected} entities detected across ${scenes.length} scenes`
    );

    return finalResults;
  } catch (err) {
    const elapsed = Date.now() - startTime;

    if (err.message.includes("timeout")) {
      log.warn(
        { sceneCount: uncachedScenes.length, timeMs: elapsed },
        "⚠️ ENTITY DETECTION: Batch detection timeout after 60s - returning empty entities"
      );
    } else {
      log.error(
        {
          err: err.message,
          stack: err.stack?.split("\n").slice(0, 3).join("\n"),
          sceneCount: uncachedScenes.length,
        },
        `❌ ENTITY DETECTION: Batch detection failed - ${err.message}`
      );
    }

    // Return scenes with empty entities on failure (graceful degradation)
    return scenes.map((scene) => ({
      ...scene,
      entityDetection: {
        entities: [],
        detectionTimeMs: elapsed,
        cached: false,
      },
    }));
  }
}
