import { useState, useEffect } from 'react'
import { createNiche, updateNiche, fetchVoices, fetchMusic } from '../../lib/api'

const TTS_PROVIDERS = [
  { value: 'edge-tts', label: 'Edge-TTS (Microsoft)' },
  { value: 'fish-audio', label: 'Fish Audio' }
]

const EDGE_VOICES = [
  'en-US-AndrewNeural',
  'en-US-BrianNeural',
  'en-US-ChristopherNeural',
  'en-GB-RyanNeural',
  'en-GB-SoniaNeural'
]

const FISH_VOICES = [
  { id: '3cd5d89dd17a4709903c79ee8f6334ec', name: 'NIGHTMARE (Calm)' },
  { id: 'c5f56a6cc2ec4fa8920cb4c5889a3fb7', name: 'SLAX' },
  { id: 'a71d8b7cfd8c488a8353473e012cf40d', name: 'EXPLAINER (Energetic)' },
  { id: '5ff8e1e9dca74af9979d00e126b52cbe', name: 'ENGAGING NARRATOR' },
  { id: '0327fdb5da9e4fd782899a8058c8ae2b', name: 'ALEX' }
]

/**
 * NicheForm - Create or edit a niche
 */
export function NicheForm({ niche, onSave, onCancel }) {
  const isEdit = !!niche

  const [name, setName] = useState(niche?.name || '')
  const [description, setDescription] = useState(niche?.description || '')
  const [icon, setIcon] = useState(niche?.icon || '📁')
  const [voiceProvider, setVoiceProvider] = useState(niche?.voiceProvider || 'edge-tts')
  const [voiceName, setVoiceName] = useState(niche?.voiceName || EDGE_VOICES[0])
  const [voiceReferenceId, setVoiceReferenceId] = useState(niche?.voiceReferenceId || FISH_VOICES[0].id)
  
  // Music configuration
  const [defaultMusicId, setDefaultMusicId] = useState(niche?.defaultMusicId || null)
  const [musicVolume, setMusicVolume] = useState(niche?.musicVolume || 0.20)
  const [musicFadeInSeconds, setMusicFadeInSeconds] = useState(niche?.musicFadeInSeconds || 2.0)
  const [musicFadeOutSeconds, setMusicFadeOutSeconds] = useState(niche?.musicFadeOutSeconds || 3.0)
  
  const [initialPrompt, setInitialPrompt] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  
  // Custom voices from database
  const [customVoices, setCustomVoices] = useState([])
  const [loadingVoices, setLoadingVoices] = useState(false)
  
  // Music library
  const [musicTracks, setMusicTracks] = useState([])
  const [loadingMusic, setLoadingMusic] = useState(false)
  
  // AI Generation Configuration (Phase 2)
  const [visualMode, setVisualMode] = useState(niche?.visualMode || 'stock')
  const [characterDescription, setCharacterDescription] = useState(niche?.characterDescription || '')
  const [characterModel, setCharacterModel] = useState(niche?.characterModel || 'cloudflare')  // Default to Cloudflare
  const [characterSeed, setCharacterSeed] = useState(niche?.characterSeed || '')
  const [characterStyle, setCharacterStyle] = useState(niche?.characterStyle || '')
  const [characterNegativePrompt, setCharacterNegativePrompt] = useState(niche?.characterNegativePrompt || '')
  const [consistencyStrength, setConsistencyStrength] = useState(niche?.consistencyStrength || 'high')

  useEffect(() => {
    loadCustomVoices()
    loadMusicLibrary()
  }, [])

  async function loadCustomVoices() {
    try {
      setLoadingVoices(true)
      const data = await fetchVoices()
      setCustomVoices(data.voices || [])
    } catch (err) {
      console.error('Failed to load custom voices:', err)
    } finally {
      setLoadingVoices(false)
    }
  }
  
  async function loadMusicLibrary() {
    try {
      setLoadingMusic(true)
      const data = await fetchMusic()
      setMusicTracks(data || [])
    } catch (err) {
      console.error('Failed to load music library:', err)
    } finally {
      setLoadingMusic(false)
    }
  }

  const canSubmit = name.trim().length > 0 && 
    (!isEdit || true) && // Edit doesn't require prompt
    (isEdit || (initialPrompt.trim().length > 0 && initialPrompt.length <= 6000)) // Create requires initial prompt within limit

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return

    setSubmitting(true)
    setError(null)

    try {
      const data = {
        name: name.trim(),
        description: description.trim(),
        icon,
        voiceProvider,
        voiceName: voiceProvider === 'edge-tts' ? voiceName : null,
        voiceReferenceId: voiceProvider === 'fish-audio' ? voiceReferenceId : null,
        defaultMusicId: defaultMusicId || null,
        musicVolume: parseFloat(musicVolume),
        musicFadeInSeconds: parseFloat(musicFadeInSeconds),
        musicFadeOutSeconds: parseFloat(musicFadeOutSeconds),
        // AI Generation fields
        visualMode,
        characterDescription: characterDescription.trim() || null,
        characterModel,
        characterSeed: characterSeed ? parseInt(characterSeed) : null,
        characterStyle: characterStyle.trim() || null,
        characterNegativePrompt: characterNegativePrompt.trim() || null,
        consistencyStrength
      }

      if (isEdit) {
        await updateNiche(niche.id, data)
      } else {
        await createNiche({
          ...data,
          initialPrompt: initialPrompt.trim(),
          notes: notes.trim() || 'Initial version'
        })
      }

      onSave()
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-zinc-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-zinc-800">
            {isEdit ? 'Edit Niche' : 'Create New Niche'}
          </h2>
          <button
            onClick={onCancel}
            className="p-2 text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
              {error}
            </div>
          )}

          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1">
              Niche Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Sleep Stories, Tech Explainers"
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          {/* Icon */}
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1">
              Icon Emoji
            </label>
            <input
              type="text"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              placeholder="🌙"
              maxLength={4}
              className="w-24 px-3 py-2 text-2xl text-center border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-zinc-500">Choose an emoji that represents this niche</p>
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of this niche/channel..."
              rows={2}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          {/* Voice Configuration */}
          <div className="border-t border-zinc-200 pt-4">
            <h3 className="text-sm font-semibold text-zinc-700 mb-3">Voice Configuration</h3>
            
            {/* TTS Provider */}
            <div className="mb-3">
              <label className="block text-sm font-medium text-zinc-700 mb-1">
                TTS Provider *
              </label>
              <select
                value={voiceProvider}
                onChange={(e) => setVoiceProvider(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {TTS_PROVIDERS.map(provider => (
                  <option key={provider.value} value={provider.value}>
                    {provider.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Edge TTS Voice */}
            {voiceProvider === 'edge-tts' && (
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">
                  Edge-TTS Voice *
                </label>
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {EDGE_VOICES.map(voice => (
                    <option key={voice} value={voice}>{voice}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Fish Audio Voice */}
            {voiceProvider === 'fish-audio' && (
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">
                  Fish Audio Voice *
                </label>
                <select
                  value={voiceReferenceId}
                  onChange={(e) => setVoiceReferenceId(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <optgroup label="Built-in Voices">
                    {FISH_VOICES.map(voice => (
                      <option key={voice.id} value={voice.id}>{voice.name}</option>
                    ))}
                  </optgroup>
                  {customVoices.length > 0 && (
                    <optgroup label="Custom Voices">
                      {customVoices.filter(v => v.provider === 'fish-audio').map(voice => (
                        <option key={voice.id} value={voice.voiceId}>
                          {voice.name} {voice.description ? `(${voice.description})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <p className="mt-1 text-xs text-zinc-500">
                  Reference ID: {voiceReferenceId}
                </p>
                {customVoices.length === 0 && !loadingVoices && (
                  <p className="mt-2 text-xs text-blue-600">
                    💡 Add custom voices in Settings → Custom Voices
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Music Configuration */}
          <div className="border-t border-zinc-200 pt-4">
            <h3 className="text-sm font-semibold text-zinc-700 mb-3">Background Music (Optional)</h3>
            
            {/* Music Selector */}
            <div className="mb-3">
              <label className="block text-sm font-medium text-zinc-700 mb-1">
                Default Music Track
              </label>
              <select
                value={defaultMusicId || ''}
                onChange={(e) => setDefaultMusicId(e.target.value ? parseInt(e.target.value) : null)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">No background music</option>
                {musicTracks.map(track => (
                  <option key={track.id} value={track.id}>
                    {track.name} ({track.mood} • {Math.floor(track.durationSeconds / 60)}:{Math.floor(track.durationSeconds % 60).toString().padStart(2, '0')})
                  </option>
                ))}
              </select>
              {loadingMusic && (
                <p className="mt-1 text-xs text-zinc-500">Loading music library...</p>
              )}
              {!loadingMusic && musicTracks.length === 0 && (
                <p className="mt-1 text-xs text-blue-600">
                  💡 Upload music in Settings → Music Library
                </p>
              )}
            </div>

            {/* Music Controls (only if music selected) */}
            {defaultMusicId && (
              <div className="space-y-3 bg-purple-50 p-3 rounded-lg">
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Music Volume: {(musicVolume * 100).toFixed(0)}%
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="0.5"
                    step="0.05"
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(parseFloat(e.target.value))}
                    className="w-full"
                  />
                  <p className="text-xs text-zinc-500 mt-1">
                    Recommended: 15-25% to not overpower narration
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">
                      Fade In (seconds)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.5"
                      value={musicFadeInSeconds}
                      onChange={(e) => setMusicFadeInSeconds(parseFloat(e.target.value))}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">
                      Fade Out (seconds)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.5"
                      value={musicFadeOutSeconds}
                      onChange={(e) => setMusicFadeOutSeconds(parseFloat(e.target.value))}
                      className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* AI Image Generation Configuration */}
          <div className="border-t border-zinc-200 pt-4">
            <h3 className="text-sm font-semibold text-zinc-700 mb-3">
              🎨 Visual Source
            </h3>
            
            {/* Visual Mode Selector */}
            <div className="mb-3">
              <label className="block text-sm font-medium text-zinc-700 mb-1">
                Image Source *
              </label>
              <select
                value={visualMode}
                onChange={(e) => setVisualMode(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="stock">📸 Stock Photos/Videos (Pexels, Pixabay)</option>
                <option value="ai_generated">🤖 AI-Generated Images (FREE - Pollinations.ai)</option>
              </select>
              <p className="mt-1 text-xs text-zinc-500">
                {visualMode === 'stock' 
                  ? 'Use real photos and videos from stock sites (generic, no character consistency)'
                  : 'Generate custom images with consistent characters (perfect for stories, branded content)'}
              </p>
            </div>

            {/* AI Generation Settings (only if ai_generated selected) */}
            {visualMode === 'ai_generated' && (
              <div className="space-y-3 bg-gradient-to-br from-purple-50 to-pink-50 p-4 rounded-lg border border-purple-200">
                <div className="flex items-start gap-2 mb-2">
                  <svg className="w-5 h-5 text-purple-600 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v3h8v-3zM6 8a2 2 0 11-4 0 2 2 0 014 0zM16 18v-3a5.972 5.972 0 00-.75-2.906A3.005 3.005 0 0119 15v3h-3zM4.75 12.094A5.973 5.973 0 004 15v3H1v-3a3 3 0 013.75-2.906z" />
                  </svg>
                  <div>
                    <h4 className="text-sm font-semibold text-purple-900">Character Consistency</h4>
                    <p className="text-xs text-purple-700">Define your character once, appears consistently across all scenes</p>
                  </div>
                </div>

                {/* Character Description */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Character Description *
                  </label>
                  <textarea
                    value={characterDescription}
                    onChange={(e) => setCharacterDescription(e.target.value)}
                    placeholder="Example: a simple stick figure character with perfectly round head (50px diameter), straight vertical body (2px thick, 80px tall), horizontal arms (40px wide), straight legs (30px each), pure black lines on white background, minimalist geometric style"
                    rows={4}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
                  />
                  <p className="mt-1 text-xs text-zinc-500">
                    Describe ONLY the character's fixed appearance (face, body, colors, style). Do NOT describe actions or scenes.
                  </p>
                </div>

                {/* Character Style (Phase 2) */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Style Keywords
                  </label>
                  <input
                    type="text"
                    value={characterStyle}
                    onChange={(e) => setCharacterStyle(e.target.value)}
                    placeholder="minimalist geometric art, vector style, flat colors, uniform line weight"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <p className="mt-1 text-xs text-zinc-500">
                    Art style keywords to reinforce visual consistency (Phase 2 enhancement)
                  </p>
                </div>

                {/* Character Model */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    AI Model
                  </label>
                  <select
                    value={characterModel}
                    onChange={(e) => setCharacterModel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <optgroup label="⭐ Cloudflare Workers AI (FREE - 100k/day)">
                      <option value="cloudflare">Stable Diffusion XL (Recommended - FREE)</option>
                      <option value="stable-diffusion">Stable Diffusion (Alternative)</option>
                    </optgroup>
                    <optgroup label="🆓 Pollinations.ai (FREE - Unlimited)">
                      <option value="flux">Flux (Balanced)</option>
                      <option value="flux-realism">Flux Realism (Photorealistic)</option>
                      <option value="flux-anime">Flux Anime (Anime/Manga style)</option>
                      <option value="flux-3d">Flux 3D (3D rendered look)</option>
                      <option value="turbo">Turbo (Fastest, lower quality)</option>
                    </optgroup>
                  </select>
                  <p className="mt-1 text-xs text-zinc-500">
                    {(characterModel === 'cloudflare' || characterModel === 'stable-diffusion')
                      ? '✅ FREE (100,000 images/day) - High quality Stable Diffusion XL'
                      : 'FREE unlimited - Basic quality, good for testing'}
                  </p>
                </div>

                {/* Character Seed */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Character Seed (Optional)
                  </label>
                  <input
                    type="number"
                    value={characterSeed}
                    onChange={(e) => setCharacterSeed(e.target.value)}
                    placeholder="Leave empty for random (e.g., 123456)"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <p className="mt-1 text-xs text-zinc-500">
                    Fixed seed = same character across ALL videos in this niche. Leave empty to generate unique character per video.
                  </p>
                </div>

                {/* Negative Prompt (Phase 2) */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Negative Prompt (Things to Avoid)
                  </label>
                  <textarea
                    value={characterNegativePrompt}
                    onChange={(e) => setCharacterNegativePrompt(e.target.value)}
                    placeholder="multiple characters, variations in design, different proportions, 3D rendering, realistic style, shadows, gradients, color"
                    rows={2}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
                  />
                  <p className="mt-1 text-xs text-zinc-500">
                    Specify unwanted elements to improve consistency (Phase 2 enhancement)
                  </p>
                </div>

                {/* Consistency Strength (Phase 2) */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Consistency Strength
                  </label>
                  <select
                    value={consistencyStrength}
                    onChange={(e) => setConsistencyStrength(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="low">Low (Artistic freedom, may vary)</option>
                    <option value="medium">Medium (Balanced)</option>
                    <option value="high">High (Recommended - Strong consistency)</option>
                    <option value="maximum">Maximum (Strictest consistency)</option>
                  </select>
                  <p className="mt-1 text-xs text-zinc-500">
                    How aggressively to enforce character consistency (Phase 2 enhancement)
                  </p>
                </div>

                {/* Info Box */}
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mt-3">
                  <div className="flex gap-2">
                    <svg className="w-5 h-5 text-blue-600 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                    </svg>
                    <div className="text-xs text-blue-800">
                      <p className="font-semibold mb-1">💡 Tips for Best Results:</p>
                      <ul className="list-disc list-inside space-y-0.5">
                        <li>Be VERY specific about measurements (50px head, 80px body)</li>
                        <li>Simpler characters = better consistency (stick figures work great!)</li>
                        <li>Use "high" or "maximum" consistency for professional content</li>
                        <li>Test your character first before creating full videos</li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Initial Prompt (Create only) */}
          {!isEdit && (
            <div className="border-t border-zinc-200 pt-4">
              <h3 className="text-sm font-semibold text-zinc-700 mb-3">Initial Prompt (v1.0)</h3>
              
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-medium text-zinc-700">
                    Gemini Prompt *
                  </label>
                  <span className={`text-xs font-medium ${
                    initialPrompt.length > 6000 
                      ? 'text-red-600' 
                      : initialPrompt.length > 5500 
                      ? 'text-orange-600' 
                      : 'text-zinc-500'
                  }`}>
                    {initialPrompt.length} / 6000 characters
                  </span>
                </div>
                <textarea
                  value={initialPrompt}
                  onChange={(e) => setInitialPrompt(e.target.value)}
                  placeholder="You are generating stock visual search keywords for..."
                  rows={8}
                  maxLength={6000}
                  className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:outline-none focus:ring-2 resize-none ${
                    initialPrompt.length > 6000
                      ? 'border-red-300 focus:ring-red-500'
                      : 'border-zinc-300 focus:ring-blue-500'
                  }`}
                  required
                />
                {initialPrompt.length > 6000 && (
                  <p className="mt-1 text-xs text-red-600">
                    ⚠️ Prompt exceeds maximum length (6000 characters)
                  </p>
                )}
                {initialPrompt.length > 5500 && initialPrompt.length <= 6000 && (
                  <p className="mt-1 text-xs text-orange-600">
                    ⚠️ Approaching maximum length
                  </p>
                )}
                <p className="mt-1 text-xs text-zinc-500">
                  This prompt will be used by Gemini to generate visual search keywords
                </p>
              </div>

              <div className="mt-3">
                <label className="block text-sm font-medium text-zinc-700 mb-1">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Initial version - nature focused"
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-4 border-t border-zinc-200">
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit || submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Saving...' : (isEdit ? 'Save Changes' : 'Create Niche')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
