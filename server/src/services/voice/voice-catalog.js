'use strict';

/**
 * Voice catalog — single source of truth for the voices a user can pick.
 * (jobs.routes validation, the picker UI and the zero-config brief all read this.)
 *
 * Custom Fish Audio voices a user added (custom_voices table) are merged in by
 * the /api/voices/catalog route; they are not listed here.
 */

const EDGE_VOICES = [
  { id: 'en-US-BrianNeural', name: 'Brian', gender: 'male', description: 'Warm, clear — documentary & science', tags: ['recommended'] },
  { id: 'en-US-AndrewNeural', name: 'Andrew', gender: 'male', description: 'Natural, conversational — all-round', tags: [] },
  { id: 'en-US-ChristopherNeural', name: 'Christopher', gender: 'male', description: 'Deep, authoritative — finance & crime', tags: [] },
  { id: 'en-US-AriaNeural', name: 'Aria', gender: 'female', description: 'Expressive, upbeat', tags: [] },
  { id: 'en-US-JennyNeural', name: 'Jenny', gender: 'female', description: 'Friendly, calm — health & lifestyle', tags: [] },
];

const FISH_VOICES = [
  { id: '3cd5d89dd17a4709903c79ee8f6334ec', name: 'Nightmare', gender: null, description: 'Dark, dramatic — horror & true crime', tags: [] },
  { id: 'c5f56a6cc2ec4fa8920cb4c5889a3fb7', name: 'SLAX', gender: null, description: 'Bold, energetic', tags: [] },
  { id: '5b5fab5900434a559c1a510dfba9289a', name: 'Explainer', gender: null, description: 'Clear, steady — explainers', tags: ['recommended'] },
  { id: '5ff8e1e9dca74af9979d00e126b52cbe', name: 'Engaging Narrator', gender: null, description: 'Storytelling, engaging', tags: [] },
  { id: '1d52151a55eb4878a997bd06e816b5f6', name: 'Alex', gender: null, description: 'Casual, friendly', tags: [] },
];

const BY_PROVIDER = {
  'edge-tts': EDGE_VOICES,
  'fish-audio': FISH_VOICES,
};

/** Default Fish voice per style preset (zero-config when the user picked Fish but no voice). */
const FISH_DEFAULT_BY_PRESET = {
  true_crime: '3cd5d89dd17a4709903c79ee8f6334ec', // Nightmare
  history: '5ff8e1e9dca74af9979d00e126b52cbe', // Engaging Narrator
  motivation: 'c5f56a6cc2ec4fa8920cb4c5889a3fb7', // SLAX
};
const FISH_FALLBACK = '5b5fab5900434a559c1a510dfba9289a'; // Explainer

const PROVIDERS = Object.keys(BY_PROVIDER);

function listCatalog() {
  return PROVIDERS.map((provider) => ({
    provider,
    voices: BY_PROVIDER[provider].map((v) => ({ ...v, provider, custom: false })),
  }));
}

function builtinIds(provider) {
  return (BY_PROVIDER[provider] || []).map((v) => v.id);
}

function isBuiltinVoice(provider, voiceId) {
  return builtinIds(provider).includes(voiceId);
}

function defaultFishVoice(presetId) {
  return FISH_DEFAULT_BY_PRESET[presetId] || FISH_FALLBACK;
}

module.exports = {
  PROVIDERS,
  EDGE_VOICES,
  FISH_VOICES,
  listCatalog,
  builtinIds,
  isBuiltinVoice,
  defaultFishVoice,
};
