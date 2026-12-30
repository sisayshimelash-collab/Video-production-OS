'use strict';

/**
 * Built-in style presets — replace hand-made "niches" in zero-config mode.
 *
 * The creative brief picks ONE preset (or falls back to `general`) from the
 * script. Users never create or edit these.
 *
 * Fields:
 *   keywords        – lowercase terms used by the offline heuristic classifier
 *   videoMode       – id from modes.config.js (long-form default)
 *   captionStyle    – classic | karaoke | pop
 *   voice           – edge-tts voice id (must be in jobs.routes ALLOWED_EDGE_VOICES)
 *   pace            – slow | medium | fast
 *   musicMood       – free text used for music selection (future) and logging
 *   keywordGuidance – instructions appended to the Gemini visual-keyword prompt
 */

const PRESETS = {
  general: {
    id: 'general',
    label: 'General',
    keywords: [],
    videoMode: 'explainer',
    captionStyle: 'classic',
    voice: 'en-US-AndrewNeural',
    pace: 'medium',
    musicMood: 'neutral, light background',
    keywordGuidance:
      'Choose clear, concrete, literal visuals that directly illustrate what the narration says. ' +
      'Prefer real photography and footage over abstract imagery. Avoid text-heavy images and logos.',
  },
  finance: {
    id: 'finance',
    label: 'Finance & Business',
    keywords: [
      'money', 'invest', 'investing', 'stock', 'stocks', 'market', 'crypto', 'bitcoin', 'inflation',
      'bank', 'economy', 'economic', 'profit', 'revenue', 'startup', 'wealth', 'debt', 'tax',
      'interest rate', 'recession', 'business', 'billion', 'million', 'ceo', 'company',
    ],
    videoMode: 'explainer',
    captionStyle: 'karaoke',
    voice: 'en-US-ChristopherNeural',
    pace: 'medium',
    musicMood: 'confident, modern, steady pulse',
    keywordGuidance:
      'Financial/business content. Prefer: city skylines, trading screens and charts, offices, banknotes and coins, ' +
      'storefronts, factories, handshakes, graphs. When the narration states a number, percentage or comparison, ' +
      'favour data-visual scenes. Avoid generic smiling stock-photo people.',
  },
  history: {
    id: 'history',
    label: 'History',
    keywords: [
      'ancient', 'empire', 'war', 'king', 'queen', 'emperor', 'century', 'medieval', 'revolution',
      'dynasty', 'battle', 'civilization', 'roman', 'egypt', 'pharaoh', 'napoleon', 'soldier',
      'colony', 'treaty', 'history', 'historical', 'bc', 'ad ',
    ],
    videoMode: 'documentary',
    captionStyle: 'classic',
    voice: 'en-US-BrianNeural',
    pace: 'slow',
    musicMood: 'cinematic, orchestral, solemn',
    keywordGuidance:
      'Historical documentary. Prefer archival photographs, paintings, maps, monuments, ruins, artefacts and period ' +
      'architecture. Name the specific person, place or event when known so real images can be found. ' +
      'Avoid modern stock imagery unless the narration is explicitly modern.',
  },
  science: {
    id: 'science',
    label: 'Science & Nature',
    keywords: [
      'scientist', 'research', 'study', 'experiment', 'universe', 'space', 'planet', 'galaxy', 'atom',
      'quantum', 'species', 'evolution', 'dna', 'cell', 'physics', 'chemistry', 'biology', 'climate',
      'ocean', 'animal', 'brain', 'neuron', 'energy', 'telescope', 'fossil',
    ],
    videoMode: 'documentary',
    captionStyle: 'karaoke',
    voice: 'en-US-AndrewNeural',
    pace: 'medium',
    musicMood: 'curious, ambient, wonder',
    keywordGuidance:
      'Science/nature content. Prefer macro and microscopy, space imagery, laboratory scenes, wildlife and natural ' +
      'phenomena, diagrams and clean illustrations of the concept. Be specific about the species, object or process.',
  },
  tech: {
    id: 'tech',
    label: 'Technology & AI',
    keywords: [
      'ai', 'artificial intelligence', 'software', 'app', 'robot', 'algorithm', 'startup', 'chip',
      'silicon', 'internet', 'data', 'cyber', 'hacker', 'code', 'programming', 'smartphone', 'gpu',
      'machine learning', 'cloud', 'blockchain', 'tech', 'technology', 'gadget',
    ],
    videoMode: 'explainer',
    captionStyle: 'pop',
    voice: 'en-US-AndrewNeural',
    pace: 'fast',
    musicMood: 'futuristic, electronic, upbeat',
    keywordGuidance:
      'Technology content. Prefer circuit boards, servers and data centres, code on screens, robotics, devices in use, ' +
      'futuristic interfaces. Name the product/company when mentioned. Avoid dated 2000s-era computer imagery.',
  },
  true_crime: {
    id: 'true_crime',
    label: 'True Crime & Mystery',
    keywords: [
      'murder', 'killer', 'detective', 'police', 'crime', 'victim', 'suspect', 'investigation', 'mystery',
      'disappeared', 'missing', 'trial', 'prison', 'serial', 'fbi', 'case', 'evidence', 'haunted',
      'unsolved', 'conspiracy',
    ],
    videoMode: 'documentary',
    captionStyle: 'classic',
    voice: 'en-US-ChristopherNeural',
    pace: 'slow',
    musicMood: 'dark, tense, suspenseful',
    keywordGuidance:
      'True crime / mystery. Prefer moody, low-light atmospheric imagery: empty streets at night, police tape, ' +
      'old documents and case files, courthouses, fog, abandoned buildings. Never show graphic violence or identifiable ' +
      'real victims; favour atmosphere and locations.',
  },
  motivation: {
    id: 'motivation',
    label: 'Motivation & Self-improvement',
    keywords: [
      'success', 'discipline', 'habit', 'mindset', 'motivation', 'goal', 'productivity', 'confidence',
      'fear', 'growth', 'focus', 'procrastination', 'routine', 'purpose', 'dream', 'hustle', 'stoic',
      'self improvement', 'self-improvement',
    ],
    videoMode: 'short',
    captionStyle: 'pop',
    voice: 'en-US-BrianNeural',
    pace: 'fast',
    musicMood: 'driving, epic, inspirational',
    keywordGuidance:
      'Motivational content. Prefer athletes training, sunrise and mountain landscapes, silhouettes, city hustle, ' +
      'journals, workouts, climbing, running. Strong cinematic framing and dramatic lighting.',
  },
  health: {
    id: 'health',
    label: 'Health & Wellness',
    keywords: [
      'health', 'sleep', 'diet', 'nutrition', 'exercise', 'workout', 'vitamin', 'doctor', 'disease',
      'symptom', 'mental health', 'anxiety', 'stress', 'meditation', 'weight', 'gut', 'immune',
      'protein', 'cholesterol', 'medical',
    ],
    videoMode: 'explainer',
    captionStyle: 'classic',
    voice: 'en-US-JennyNeural',
    pace: 'medium',
    musicMood: 'calm, warm, reassuring',
    keywordGuidance:
      'Health/wellness content. Prefer clean bright imagery: fresh food, exercise, medical illustrations and anatomy, ' +
      'sleep, nature and calm scenes. Avoid graphic medical imagery and any imagery implying a diagnosis.',
  },
};

const PRESET_IDS = Object.keys(PRESETS);

function getPreset(id) {
  return PRESETS[id] || PRESETS.general;
}

module.exports = { PRESETS, PRESET_IDS, getPreset };
