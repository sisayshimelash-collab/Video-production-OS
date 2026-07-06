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
        musicFadeOutSeconds: parseFloat(musicFadeOutSeconds)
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
