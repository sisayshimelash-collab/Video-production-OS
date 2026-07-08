/**
 * Scene Prompt Builder for AI Generation
 * 
 * Converts scene text + character description into detailed AI image prompts
 * Bypasses the keyword system to create environmental scene descriptions
 * 
 * CRITICAL FIX: Solves the "keywords instead of prompts" problem for AI generation mode
 * - Generates 50-150 word detailed scene descriptions
 * - Includes camera framing (wide shot, not zoomed portraits)
 * - Adds environmental context (forest, village, mountains)
 * - Prevents studio backgrounds and neutral grey backgrounds
 */

/**
 * Build a detailed AI image generation prompt from scene text
 * 
 * ENHANCED: Now directly uses niche database fields for consistency
 * - job.characterDescription → character appearance
 * - job.characterStyle → artistic style keywords
 * - job.characterNegativePrompt → what to avoid
 * 
 * @param {string} sceneText - The narration text for this scene
 * @param {object} characterInfo - Character description and seed from ensureCharacterReference()
 * @param {object} job - Job configuration with niche settings
 * @returns {string} - Detailed 50-150 word image prompt
 */
function buildDetailedScenePrompt(sceneText, characterInfo, job) {
  const parts = [];
  
  // ═══════════════════════════════════════════════════════════════
  // TASK 1 FIX: Dynamically construct prompt from niche database fields
  // ═══════════════════════════════════════════════════════════════
  
  // Start with camera framing (prevents zoomed-in portraits)
  parts.push('Wide establishing shot');
  
  // Analyze scene for context
  const lowerText = sceneText.toLowerCase();
  
  // Character presence - detect if character is mentioned
  const hasCharacter = lowerText.match(/\b(he|his|him|she|her|kael|hunter|warrior|father|elder|people|character)\b/);
  
  if (hasCharacter) {
    // CRITICAL: Use character_description from niche database
    if (job.characterDescription) {
      parts.push(`of ${job.characterDescription}`);
    } else if (characterInfo && characterInfo.description) {
      // Fallback to characterInfo from cache
      parts.push(`of ${characterInfo.description}`);
    } else {
      // Last resort generic description
      parts.push('of ancient warrior character with weathered face, grey-streaked beard, leather armor with bronze details and tribal markings');
    }
  }
  
  // Actions - detect what's happening in the scene
  if (lowerText.match(/\b(prepared|preparing|getting ready|checking)\b/)) {
    parts.push('checking equipment and weapons');
  } else if (lowerText.match(/\b(handed|giving|gave|passed)\b/)) {
    parts.push('receiving item from elder, close-up on hands and object');
  } else if (lowerText.match(/\b(entered|entering|walked into|approaching)\b/)) {
    parts.push('walking into dense primeval forest, trees towering overhead');
  } else if (lowerText.match(/\b(tracked|tracking|following|stalking)\b/)) {
    parts.push('crouching low, following animal tracks through undergrowth, intense focus');
  } else if (lowerText.match(/\b(deer|animal).*\b(drink|water|stream)\b/)) {
    parts.push('observing wild deer drinking at forest stream, peaceful natural scene');
  } else if (lowerText.match(/\b(raised|raising|threw|throwing).*\b(spear|weapon)\b/)) {
    parts.push('in dynamic throwing stance with bronze-tipped spear raised overhead, full body action');
  } else if (lowerText.match(/\b(successful|proven|triumph|victory)\b/)) {
    parts.push('standing victoriously with hunted prey at feet, proud expression');
  } else if (lowerText.match(/\b(returned|returning|carrying|bringing back)\b/)) {
    parts.push('returning to village carrying hunted deer over shoulder, triumphant');
  } else if (lowerText.match(/\b(spotted|saw|noticed|discovered)\b/)) {
    parts.push('discovering something, alert and focused expression');
  } else if (lowerText.match(/\b(followed|pursuing|chase)\b/)) {
    parts.push('moving through terrain, determined expression, in motion');
  } else if (lowerText.match(/\b(found|discovered).*\b(cave|place|location)\b/)) {
    parts.push('standing before ancient cave entrance, sense of discovery');
  } else if (lowerText.match(/\b(paintings|walls|ancient)\b/)) {
    parts.push('examining cave wall paintings, torch light, ancient artwork visible');
  } else if (lowerText.match(/\b(realized|understood|knew)\b/)) {
    parts.push('moment of realization, thoughtful expression');
  } else if (lowerText.match(/\b(raced|running|hurrying)\b/)) {
    parts.push('running through forest, urgent movement, dynamic action');
  } else if (lowerText.match(/\b(listened|hearing|told)\b/)) {
    parts.push('listening intently to elder, village gathering, community scene');
  } else if (lowerText.match(/\b(prepared|preparing|building)\b.*\b(defense|spear|weapon)\b/)) {
    parts.push('preparing weapons and defenses, group of warriors working together');
  } else if (lowerText.match(/\b(emerged|appeared|came)\b/)) {
    parts.push('tense moment, anticipation, watching forest edge');
  } else if (lowerText.match(/\b(beast|creature|animal|mammoth|beast)\b/)) {
    parts.push('facing massive prehistoric beast, warriors in combat stance, epic confrontation');
  } else if (lowerText.match(/\b(fire|flame|torch)\b/)) {
    parts.push('using fire as weapon or tool, dramatic lighting from flames');
  } else if (lowerText.match(/\b(retreated|fled|escaped)\b/)) {
    parts.push('beast retreating into wilderness, warriors watching, aftermath of battle');
  } else if (lowerText.match(/\b(saved|protected|defended)\b/)) {
    parts.push('village safe, sense of relief, warriors and villagers together');
  } else if (lowerText.match(/\b(story|legend|painted|told)\b/)) {
    parts.push('cave wall showing story paintings, historical record, ancient art');
  }
  
  // Settings/Environment - add rich environmental context
  if (lowerText.match(/\b(village|settlement|home|huts)\b/)) {
    parts.push('in ancient village with circular thatched huts, wooden palisade fence, central fire pit with smoke rising, children and animals visible, lived-in community');
  } else if (lowerText.match(/\b(forest|woods|trees)\b/)) {
    parts.push('in dense primeval forest with towering ancient trees, moss-covered rocks and fallen logs, ferns and rich undergrowth, dappled sunlight through canopy');
  } else if (lowerText.match(/\b(stream|river|water)\b/)) {
    parts.push('near clear forest stream flowing over smooth rocks, reflections visible, natural pristine environment');
  } else if (lowerText.match(/\b(cave|cavern)\b/)) {
    parts.push('in or near ancient cave with rough stone walls, mysterious depths, natural rock formations');
  } else if (lowerText.match(/\b(waterfall)\b/)) {
    parts.push('with majestic waterfall cascading down moss-covered rocks, mist rising, lush vegetation');
  } else if (lowerText.match(/\b(clearing|open)\b/)) {
    parts.push('in forest clearing with grass and wildflowers, surrounding trees creating natural amphitheater');
  }
  
  // Time of day - lighting context
  if (lowerText.match(/\b(morning|sunrise|dawn|early)\b/)) {
    parts.push('at sunrise with warm golden morning light, soft shadows, fresh dawn atmosphere');
  } else if (lowerText.match(/\b(sunset|dusk|evening|late)\b/)) {
    parts.push('at sunset with orange golden hour lighting, long dramatic shadows, warm evening glow');
  } else if (lowerText.match(/\b(night|darkness|dark)\b/)) {
    parts.push('at night with moonlight and firelight, dramatic chiaroscuro, mysterious shadows');
  } else if (lowerText.match(/\b(began to set|afternoon)\b/)) {
    parts.push('in late afternoon light, sun lowering, warm side-lighting');
  } else {
    parts.push('with natural daylight, clear atmosphere');
  }
  
  // Geographic features
  if (lowerText.match(/\b(mountain|mountains|peaks)\b/)) {
    parts.push('mountains visible in background, snow-capped peaks, majestic landscape');
  }
  
  if (lowerText.match(/\b(great river|river)\b/)) {
    parts.push('wide river visible, flowing water, riparian environment');
  }
  
  // Weather/atmosphere
  if (lowerText.match(/\b(fog|mist|misty)\b/)) {
    parts.push('atmospheric fog drifting through scene, mysterious ambiance');
  }
  
  if (lowerText.match(/\b(rain|storm)\b/)) {
    parts.push('rain falling, wet surfaces, dramatic weather');
  }
  
  // Composition and style instructions
  parts.push('full body visible');
  parts.push('character in environmental context');
  parts.push('cinematic composition');
  parts.push('historical realism');
  parts.push('earthy color palette with muted tones');
  parts.push('natural lighting');
  
  // ═══════════════════════════════════════════════════════════════
  // TASK 1 FIX: Use character_style from niche database
  // ═══════════════════════════════════════════════════════════════
  // Add style keywords from database if available
  if (job.characterStyle && job.characterStyle.trim()) {
    parts.push(job.characterStyle);
  }
  
  // Critical: Prevent studio/neutral backgrounds
  parts.push('NOT studio background');
  parts.push('NOT grey background');
  parts.push('NOT white background');
  parts.push('NOT neutral background');
  parts.push('NOT portrait crop');
  parts.push('NOT close-up face only');
  parts.push('NOT character reference sheet');
  parts.push('NOT turnaround view');
  
  // ═══════════════════════════════════════════════════════════════
  // TASK 1 FIX: Use character_negative_prompt from niche database
  // ═══════════════════════════════════════════════════════════════
  // Add negative prompts from database if available
  if (job.characterNegativePrompt && job.characterNegativePrompt.trim()) {
    const negatives = job.characterNegativePrompt.split(',').map(n => n.trim());
    negatives.forEach(neg => {
      if (neg) parts.push(`NOT ${neg}`);
    });
  }
  
  return parts.join(', ');
}

module.exports = {
  buildDetailedScenePrompt
};
