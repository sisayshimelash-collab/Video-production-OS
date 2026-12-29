import { useState, useEffect } from 'react'
import { PaceSelector } from './PaceSelector'
import { MatchSelector } from './MatchSelector'
import { EditStyleSelector } from './EditStyleSelector'
import api, { fetchNiches } from '../../lib/api'
import { VoicePicker } from '../voices/VoicePicker'
import { TopicToScript } from './TopicToScript'

const PLACEHOLDER = `Paste your video script here.

The system supports three formats:

1. Plain prose — just write naturally, scenes are detected automatically.

2. Paragraph breaks — separate scenes with a blank line.

3. Explicit markers — use [SCENE 1], [SCENE 2] etc. for precise control.

Example:

The Amazon rainforest covers over five million square kilometers. It is home to more species of plants and animals than any other ecosystem on Earth.

Scientists estimate that the rainforest produces twenty percent of the world's oxygen, making it critical for global climate stability.`

/**
 * Available edge-tts neural voice options.
 * value  → edge-tts voice ID passed to the CLI
 * label  → human-readable name shown in the dropdown
 * badge  → optional short tag shown next to the label
 */
const VOICE_OPTIONS = [
  {
    value: 'en-US-BrianNeural',
    label: 'Microsoft Brian (US Male)',
    badge: 'Recommended · Science / Documentary',
  },
  {
    value: 'en-US-AndrewNeural',
    label: 'Microsoft Andrew (US Male)',
    badge: null,
  },
  {
    value: 'en-US-ChristopherNeural',
    label: 'Microsoft Christopher (US Male)',
    badge: null,
  },
]

/**
 * Available Fish Audio voice options
 * value  → Fish Audio reference_id
 * label  → human-readable name
 */
const FISH_VOICE_OPTIONS = [
  {
    value: '3cd5d89dd17a4709903c79ee8f6334ec',
    label: 'Nightmare',
  },
  {
    value: 'c5f56a6cc2ec4fa8920cb4c5889a3fb7',
    label: 'SLAX',
  },
  {
    value: '5b5fab5900434a559c1a510dfba9289a',
    label: 'Explainer',
  },
  {
    value: '5ff8e1e9dca74af9979d00e126b52cbe',
    label: 'Engaging Narrator',
  },
  {
    value: '1d52151a55eb4878a997bd06e816b5f6',
    label: 'Alex',
  },
]

const DEFAULT_VOICE = VOICE_OPTIONS[0].value
const DEFAULT_FISH_VOICE = FISH_VOICE_OPTIONS[0].value
const DEFAULT_VIDEO_MODE = 'documentary'
const DEFAULT_TTS_PROVIDER = 'fish-audio'

/**
 * Available TTS provider options
 */
const TTS_PROVIDERS = [
  {
    value: 'fish-audio',
    label: 'Fish Audio',
    badge: 'Premium quality · Natural delivery · Free model available',
  },
  {
    value: 'edge-tts',
    label: 'Edge-TTS (Microsoft)',
    badge: 'Free · 100+ Voices · Word Timings',
  },
]

/**
 * JobForm — script input, narration settings, video mode selector, and job submission.
 *
 * @param {Function} onSubmit  - Called with { script, voiceModel, videoMode }
 * @param {boolean}  disabled  - Disables the form while a job is running
 */
export function JobForm({ onSubmit, disabled }) {
  const [script, setScript]         = useState('')
  const [voicePick, setVoicePick]   = useState({ provider: null, voice: null }) // zero-config voice choice (null = AI picks)
  const [pace, setPace]             = useState(null) // null = follow the style preset
  const [matchMode, setMatchMode]   = useState(null) // null = balanced
  const [editStyle, setEditStyle]   = useState(null) // null = auto
  const [autoMode, setAutoMode]     = useState(true) // zero-config: AI chooses niche/voice/style from the script
  const [voiceModel, setVoiceModel] = useState(DEFAULT_VOICE)
  const [videoMode, setVideoMode]   = useState(DEFAULT_VIDEO_MODE)
  const [videoModeTouched, setVideoModeTouched] = useState(false) // Auto mode only sends the format when you picked one
  const [ttsProvider, setTtsProvider] = useState(DEFAULT_TTS_PROVIDER)
  const [useWikimedia, setUseWikimedia] = useState(true) // Wikimedia enabled by default
  const [allowQuoteCards, setAllowQuoteCards] = useState(false) // Quote cards disabled by default
  const [useCustomPrompt, setUseCustomPrompt] = useState(false) // Custom prompt disabled by default
  const [customPrompt, setCustomPrompt] = useState('') // Custom AI prompt
  const [modes, setModes]           = useState([])
  const [loadingModes, setLoadingModes] = useState(true)
  
  // Niche management
  const [niches, setNiches] = useState([])
  const [selectedNicheId, setSelectedNicheId] = useState(null)
  const [loadingNiches, setLoadingNiches] = useState(true)

  // Update voiceModel when provider changes
  useEffect(() => {
    if (ttsProvider === 'fish-audio') {
      setVoiceModel(DEFAULT_FISH_VOICE)
    } else if (ttsProvider === 'edge-tts') {
      setVoiceModel(DEFAULT_VOICE)
    }
  }, [ttsProvider])

  // Fetch available video modes on mount
  useEffect(() => {
    async function fetchModes() {
      try {
        const response = await api.get('/jobs/modes')
        setModes(response.data)
      } catch (err) {
        console.error('Failed to fetch video modes:', err)
        // Fallback to default if fetch fails
        setModes([
          { id: 'documentary', label: 'Documentary', description: 'Cinematic, slow-paced', aspectRatio: '16:9' }
        ])
      } finally {
        setLoadingModes(false)
      }
    }
    fetchModes()
  }, [])

  // Fetch available niches on mount
  useEffect(() => {
    async function loadNiches() {
      try {
        const data = await fetchNiches()
        console.log('✅ JobForm - Loaded niches:', data.length, data)
        setNiches(data)
        // Auto-select first niche if available
        if (data.length > 0 && !selectedNicheId) {
          console.log('🎯 JobForm - Auto-selecting first niche:', data[0].id, data[0].name)
          setSelectedNicheId(data[0].id)
        }
      } catch (err) {
        console.error('❌ JobForm - Failed to fetch niches:', err)
      } finally {
        setLoadingNiches(false)
      }
    }
    loadNiches()
  }, [])

  function handleSubmit(e) {
    e.preventDefault()
    const trimmed = script.trim()
    if (trimmed.length >= 10) {
      if (autoMode) {
        // Zero-config: send ONLY the script; the server derives everything else.
        const autoJob = { script: trimmed, auto: true }
        if (voicePick.provider) autoJob.ttsProvider = voicePick.provider
        if (voicePick.voice) autoJob.voiceModel = voicePick.voice
        if (pace) autoJob.pace = pace
        if (matchMode) autoJob.matchMode = matchMode
        if (editStyle) autoJob.editStyle = editStyle
        if (videoModeTouched) autoJob.videoMode = videoMode
        onSubmit(autoJob)
        return
      }
      const jobData = { 
        script: trimmed, 
        voiceModel: selectedNicheId === 'custom' ? voiceModel : null, // Only send if custom
        videoMode, 
        ttsProvider: selectedNicheId === 'custom' ? ttsProvider : null, // Only send if custom
        useWikimedia, 
        allowQuoteCards,
        customPrompt: selectedNicheId === 'custom' && useCustomPrompt ? customPrompt.trim() : null,
        nicheId: selectedNicheId !== 'custom' && selectedNicheId ? parseInt(selectedNicheId) : null,
        ...(pace ? { pace } : {}),
        ...(matchMode ? { matchMode } : {}),
        ...(editStyle ? { editStyle } : {}),
      }
      
      console.log('🚀 JobForm - Submitting job with data:', {
        selectedNicheId,
        nicheIdParsed: jobData.nicheId,
        hasCustomPrompt: jobData.customPrompt !== null,
        customPromptLength: jobData.customPrompt?.length || 0,
        voiceModel: jobData.voiceModel,
        ttsProvider: jobData.ttsProvider
      })
      
      onSubmit(jobData)
    }
  }

  const charCount   = script.length
  const isValid     = script.trim().length >= 10
  const isOverLimit = charCount > 50000

  const selectedMode = modes.find(m => m.id === videoMode)

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <TopicToScript disabled={disabled} onGenerated={(r) => setScript(r.script)} />

      {/* Script textarea */}
      <div className="relative">
        <textarea
          value={script}
          onChange={(e) => setScript(e.target.value)}
          disabled={disabled}
          placeholder={PLACEHOLDER}
          rows={14}
          className={`
            w-full px-4 py-3 text-sm font-mono leading-relaxed
            bg-white border rounded-lg resize-none
            placeholder:text-zinc-300 text-zinc-800
            focus:outline-none focus:ring-1
            disabled:opacity-50 disabled:cursor-not-allowed
            transition-colors
            ${isOverLimit
              ? 'border-red-300 focus:ring-red-300'
              : 'border-zinc-200 focus:ring-zinc-400'
            }
          `}
        />
        <div className={`
          absolute bottom-3 right-3 text-xs tabular-nums
          ${isOverLimit ? 'text-red-500' : 'text-zinc-300'}
        `}>
          {charCount.toLocaleString()} / 50,000
        </div>
      </div>

      {/* Zero-config toggle */}
      <label className="flex items-start gap-3 bg-emerald-50 border border-emerald-100 rounded-lg px-4 py-3 cursor-pointer">
        <input
          type="checkbox"
          checked={autoMode}
          onChange={(e) => setAutoMode(e.target.checked)}
          disabled={disabled}
          className="mt-0.5"
        />
        <span>
          <span className="block text-xs font-semibold text-emerald-900">
            Auto — let AI handle everything (recommended)
          </span>
          <span className="block text-xs text-emerald-800/80 mt-0.5">
            Detects the topic and style, picks voice, visuals, captions and animations, and skips the keyword review.
            Untick to choose a niche, voice and mode yourself.
          </span>
        </span>
      </label>

      {autoMode && (
        <VoicePicker value={voicePick} onChange={setVoicePick} disabled={disabled} />
      )}

      <PaceSelector value={pace} onChange={setPace} disabled={disabled} />
      <EditStyleSelector value={editStyle} onChange={setEditStyle} disabled={disabled} />
      <MatchSelector value={matchMode} onChange={setMatchMode} disabled={disabled} />

      {!autoMode && (<>
      {/* Niche/Channel Selector */}
      <div className="bg-purple-50 border border-purple-100 rounded-lg px-4 py-3 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-purple-900">
            Channel / Niche
          </h3>
          <span className="text-[10px] text-purple-600 font-medium">RECOMMENDED</span>
        </div>

        <div className="flex flex-col gap-1">
          <select
            value={selectedNicheId || ''}
            onChange={(e) => setSelectedNicheId(e.target.value || null)}
            disabled={disabled || loadingNiches}
            className="
              w-full text-sm px-3 py-2 rounded-md
              bg-white border border-purple-200 text-purple-900
              focus:outline-none focus:ring-2 focus:ring-purple-400
              disabled:opacity-50 disabled:cursor-not-allowed
              transition-colors
            "
          >
            {loadingNiches ? (
              <option>Loading niches...</option>
            ) : (
              <>
                {niches.map((niche) => (
                  <option key={niche.id} value={niche.id}>
                    {niche.icon} {niche.name}
                  </option>
                ))}
                <option value="custom">✏️ Custom (one-time prompt)</option>
              </>
            )}
          </select>

          {/* Show niche info if selected */}
          {selectedNicheId && selectedNicheId !== 'custom' && (
            (() => {
              const niche = niches.find(n => n.id === parseInt(selectedNicheId))
              if (!niche) return null
              
              const voiceInfo = niche.voiceProvider === 'fish-audio'
                ? `Fish Audio (${niche.voiceReferenceId?.slice(0, 8)}...)`
                : `Edge TTS (${niche.voiceName})`

              return (
                <div className="p-2 bg-purple-100 rounded-md space-y-1">
                  <p className="text-[11px] text-purple-700">
                    <strong>Description:</strong> {niche.description}
                  </p>
                  <p className="text-[11px] text-purple-700">
                    <strong>Voice:</strong> {voiceInfo}
                  </p>
                  <p className="text-[11px] text-purple-700">
                    <strong>Prompt:</strong> {niche.activePrompt?.version || 'N/A'}
                    {niche.activePrompt && ` (${new Date(niche.activePrompt.updatedAt).toLocaleDateString()})`}
                  </p>
                </div>
              )
            })()
          )}
        </div>

        <div className="flex items-start gap-2 p-2 bg-purple-100 rounded-md">
          <span className="text-purple-600 text-xs">💡</span>
          <p className="text-[10px] text-purple-700 leading-relaxed">
            <strong>Tip:</strong> Niches define the AI prompt and voice for your channel. 
            Manage niches in the "Niches" tab to create new channels or update prompts.
          </p>
        </div>
      </div>

      {/* Custom AI Prompt Section */}
      {selectedNicheId === 'custom' && (
        <div className="bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="custom-prompt-toggle"
              checked={useCustomPrompt}
              onChange={(e) => setUseCustomPrompt(e.target.checked)}
              disabled={disabled}
              className="w-4 h-4 text-blue-600 border-blue-300 rounded focus:ring-blue-500 disabled:opacity-50"
            />
            <label
              htmlFor="custom-prompt-toggle"
              className="text-xs font-semibold text-blue-900 cursor-pointer select-none"
            >
              Use Custom AI Prompt
            </label>
          </div>
          <span className="text-[10px] text-blue-600 font-medium">ADVANCED</span>
        </div>

        {useCustomPrompt && (
          <div className="space-y-2">
            <p className="text-[11px] text-blue-700 leading-relaxed">
              Give custom instructions to guide how Gemini AI generates search keywords. 
              This affects visual style, era, mood, and quality preferences.
            </p>
            
            <textarea
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              disabled={disabled}
              placeholder="Example: Generate keywords emphasizing 1980s retro aesthetics with neon colors and vintage technology. Prioritize authentic period-appropriate imagery."
              rows={4}
              className="
                w-full px-3 py-2 text-xs leading-relaxed
                bg-white border border-blue-200 rounded-md resize-none
                placeholder:text-blue-300 text-blue-900
                focus:outline-none focus:ring-2 focus:ring-blue-400
                disabled:opacity-50 disabled:cursor-not-allowed
                transition-colors
              "
            />
            
            <div className="flex items-start gap-2 p-2 bg-blue-100 rounded-md">
              <span className="text-blue-600 text-xs">💡</span>
              <p className="text-[10px] text-blue-700 leading-relaxed">
                <strong>Tip:</strong> Be specific about era, style, mood, or quality. 
                You can still edit individual keywords later in the review step.
              </p>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Production settings panel */}
      <div className="bg-zinc-50 border border-zinc-100 rounded-lg px-4 py-3 space-y-3">
        <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
          Production Settings
        </p>

        {/* Video Mode Selector */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="video-mode-select"
            className="text-xs font-medium text-zinc-600"
          >
            Video Mode
          </label>

          <select
            id="video-mode-select"
            value={videoMode}
            onChange={(e) => { setVideoMode(e.target.value); setVideoModeTouched(true) }}
            disabled={disabled || loadingModes}
            className="
              w-full text-sm px-3 py-2 rounded-md
              bg-white border border-zinc-200 text-zinc-800
              focus:outline-none focus:ring-1 focus:ring-zinc-400
              disabled:opacity-50 disabled:cursor-not-allowed
              transition-colors
            "
          >
            {loadingModes ? (
              <option>Loading modes...</option>
            ) : (
              modes.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.label} ({mode.aspectRatio}) — {mode.description}
                </option>
              ))
            )}
          </select>

          {/* Mode description */}
          {selectedMode && (
            <p className="text-[11px] text-zinc-500 leading-snug">
              📐 {selectedMode.aspectRatio} · {selectedMode.description}
            </p>
          )}
        </div>

        {/* TTS Provider Selector */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="tts-provider-select"
            className="text-xs font-medium text-zinc-600"
          >
            TTS Provider
          </label>

          <select
            id="tts-provider-select"
            value={ttsProvider}
            onChange={(e) => setTtsProvider(e.target.value)}
            disabled={disabled}
            className="
              w-full text-sm px-3 py-2 rounded-md
              bg-white border border-zinc-200 text-zinc-800
              focus:outline-none focus:ring-1 focus:ring-zinc-400
              disabled:opacity-50 disabled:cursor-not-allowed
              transition-colors
            "
          >
            {TTS_PROVIDERS.map((provider) => (
              <option key={provider.value} value={provider.value}>
                {provider.label}
              </option>
            ))}
          </select>

          {/* Provider description */}
          {TTS_PROVIDERS.find((p) => p.value === ttsProvider)?.badge && (
            <p className="text-[11px] text-zinc-500 leading-snug">
              ✨ {TTS_PROVIDERS.find((p) => p.value === ttsProvider).badge}
            </p>
          )}
        </div>

        {/* Voice Model Selector - Only for Edge-TTS */}
        {ttsProvider === 'edge-tts' && (
          <div className="flex flex-col gap-1">
            <label
              htmlFor="voice-model-select"
              className="text-xs font-medium text-zinc-600"
            >
              Voice Model
            </label>

            <select
              id="voice-model-select"
              value={voiceModel}
              onChange={(e) => setVoiceModel(e.target.value)}
              disabled={disabled}
              className="
                w-full text-sm px-3 py-2 rounded-md
                bg-white border border-zinc-200 text-zinc-800
                focus:outline-none focus:ring-1 focus:ring-zinc-400
                disabled:opacity-50 disabled:cursor-not-allowed
                transition-colors
              "
            >
              {VOICE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}{opt.badge ? ` — ${opt.badge}` : ''}
                </option>
              ))}
            </select>

            {/* Inline hint for the selected voice */}
            {VOICE_OPTIONS.find((o) => o.value === voiceModel)?.badge && (
              <p className="text-[11px] text-zinc-400 leading-snug">
                ★&nbsp;{VOICE_OPTIONS.find((o) => o.value === voiceModel).badge}
              </p>
            )}
          </div>
        )}

        {/* Fish Audio Voice Selector */}
        {ttsProvider === 'fish-audio' && (
          <div className="flex flex-col gap-1">
            <label
              htmlFor="fish-voice-select"
              className="text-xs font-medium text-zinc-600"
            >
              Fish Audio Voice
            </label>

            <select
              id="fish-voice-select"
              value={voiceModel}
              onChange={(e) => setVoiceModel(e.target.value)}
              disabled={disabled}
              className="
                w-full text-sm px-3 py-2 rounded-md
                bg-white border border-zinc-200 text-zinc-800
                focus:outline-none focus:ring-1 focus:ring-zinc-400
                disabled:opacity-50 disabled:cursor-not-allowed
                transition-colors
              "
            >
              {FISH_VOICE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <p className="text-[11px] text-zinc-500 leading-snug">
              🐟 Free model with custom AI voice
            </p>
          </div>
        )}

        {/* Wikimedia Commons Toggle */}
        <div className="flex items-center justify-between pt-2 border-t border-zinc-200">
          <div className="flex flex-col gap-0.5">
            <label
              htmlFor="wikimedia-toggle"
              className="text-xs font-medium text-zinc-600 cursor-pointer"
            >
              Wikimedia Commons Images
            </label>
            <p className="text-[11px] text-zinc-400 leading-snug">
              Real historical photos and entity images
            </p>
          </div>
          
          <button
            type="button"
            id="wikimedia-toggle"
            role="switch"
            aria-checked={useWikimedia}
            onClick={() => setUseWikimedia(!useWikimedia)}
            disabled={disabled}
            className={`
              relative inline-flex h-6 w-11 items-center rounded-full
              transition-colors focus:outline-none focus:ring-2 focus:ring-zinc-400 focus:ring-offset-2
              disabled:opacity-50 disabled:cursor-not-allowed
              ${useWikimedia ? 'bg-zinc-900' : 'bg-zinc-300'}
            `}
          >
            <span
              className={`
                inline-block h-4 w-4 transform rounded-full bg-white transition-transform
                ${useWikimedia ? 'translate-x-6' : 'translate-x-1'}
              `}
            />
          </button>
        </div>

        {/* Quote Card Fallback Toggle */}
        <div className="flex items-center justify-between pt-2 border-t border-zinc-200">
          <div className="flex flex-col gap-0.5">
            <label
              htmlFor="quote-card-toggle"
              className="text-xs font-medium text-zinc-600 cursor-pointer"
            >
              Allow Quote Card Fallbacks
            </label>
            <p className="text-[11px] text-zinc-400 leading-snug">
              Use text quotes when no images found (shows black screen if disabled)
            </p>
          </div>
          
          <button
            type="button"
            id="quote-card-toggle"
            role="switch"
            aria-checked={allowQuoteCards}
            onClick={() => setAllowQuoteCards(!allowQuoteCards)}
            disabled={disabled}
            className={`
              relative inline-flex h-6 w-11 items-center rounded-full
              transition-colors focus:outline-none focus:ring-2 focus:ring-zinc-400 focus:ring-offset-2
              disabled:opacity-50 disabled:cursor-not-allowed
              ${allowQuoteCards ? 'bg-zinc-900' : 'bg-zinc-300'}
            `}
          >
            <span
              className={`
                inline-block h-4 w-4 transform rounded-full bg-white transition-transform
                ${allowQuoteCards ? 'translate-x-6' : 'translate-x-1'}
              `}
            />
          </button>
        </div>
      </div>

      </>)}

      <button
        type="submit"
        disabled={disabled || !isValid || isOverLimit || loadingModes}
        className="
          w-full py-2.5 px-4 text-sm font-medium
          bg-zinc-900 text-white rounded-lg
          hover:bg-zinc-700 active:bg-zinc-800
          disabled:opacity-40 disabled:cursor-not-allowed
          transition-colors duration-150
        "
      >
        {disabled ? 'Generating…' : 'Generate Video'}
      </button>
    </form>
  )
}
