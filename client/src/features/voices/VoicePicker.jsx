import { useEffect, useRef, useState, useCallback } from 'react'
import api from '../../lib/api'

const PROVIDER_LABELS = {
  'edge-tts': 'Edge TTS (free)',
  'fish-audio': 'Fish Audio',
}

/**
 * VoicePicker — choose a narration voice with an audible preview.
 *
 * value:    { provider: string|null, voice: string|null }   (null/null = AI picks)
 * onChange: (value) => void
 *
 * Previews are fetched once per voice (the server caches them too) and played
 * through a single shared <audio>, so only one voice plays at a time.
 */
export function VoicePicker({ value, onChange, disabled }) {
  const [catalog, setCatalog] = useState(null) // [{ provider, voices: [] }]
  const [loadError, setLoadError] = useState(false)
  const [userTab, setUserTab] = useState(null)
  const [loadingKey, setLoadingKey] = useState(null)
  const [playingKey, setPlayingKey] = useState(null)
  const [errorKey, setErrorKey] = useState(null)

  const audioRef = useRef(null)
  const urlCache = useRef(new Map()) // key -> object URL

  useEffect(() => {
    let cancelled = false
    api.get('/voices/catalog')
      .then(({ data }) => { if (!cancelled) setCatalog(data.providers || []) })
      .catch(() => { if (!cancelled) setLoadError(true) })
    return () => { cancelled = true }
  }, [])

  // Visible tab: the user's last click, else the provider of the selected voice, else Edge
  const tab = userTab || value?.provider || 'edge-tts'

  const stop = useCallback(() => {
    const a = audioRef.current
    if (a) { a.pause(); a.currentTime = 0 }
    setPlayingKey(null)
  }, [])

  useEffect(() => {
    const cache = urlCache.current
    return () => {
      stop()
      for (const url of cache.values()) URL.revokeObjectURL(url)
      cache.clear()
    }
  }, [stop])

  async function preview(provider, voiceId) {
    const key = `${provider}:${voiceId}`
    if (playingKey === key) { stop(); return }
    stop()
    setErrorKey(null)
    try {
      let url = urlCache.current.get(key)
      if (!url) {
        setLoadingKey(key)
        const res = await api.get('/voices/preview', {
          params: { provider, voice: voiceId },
          responseType: 'blob',
        })
        url = URL.createObjectURL(res.data)
        urlCache.current.set(key, url)
      }
      if (!audioRef.current) audioRef.current = new Audio()
      const a = audioRef.current
      a.src = url
      a.onended = () => setPlayingKey(null)
      await a.play()
      setPlayingKey(key)
    } catch {
      setErrorKey(key)
    } finally {
      setLoadingKey(null)
    }
  }

  const isAuto = !value?.provider && !value?.voice
  const group = catalog?.find((g) => g.provider === tab)

  return (
    <div className="bg-white border border-zinc-200 rounded-lg px-4 py-3 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-zinc-900">Narration voice</h3>
        <span className="text-[11px] text-zinc-400">Click ▶ to hear a sample</span>
      </div>

      <label className={`flex items-center gap-2 text-xs cursor-pointer ${disabled ? 'opacity-50' : ''}`}>
        <input
          type="radio"
          name="voice-pick"
          checked={isAuto}
          disabled={disabled}
          onChange={() => { stop(); onChange({ provider: null, voice: null }) }}
        />
        <span className="font-medium text-zinc-800">Auto</span>
        <span className="text-zinc-500">— AI picks a voice that fits the script</span>
      </label>

      {loadError && (
        <p className="text-xs text-amber-700">
          Couldn&apos;t load the voice list — the AI will choose a voice automatically.
        </p>
      )}
      {!catalog && !loadError && <p className="text-xs text-zinc-400">Loading voices…</p>}

      {catalog && (
        <>
          <div className="flex gap-1 border-b border-zinc-100">
            {catalog.map((g) => (
              <button
                key={g.provider}
                type="button"
                onClick={() => setUserTab(g.provider)}
                className={`px-3 py-1.5 text-xs -mb-px border-b-2 transition-colors ${
                  tab === g.provider
                    ? 'border-zinc-900 text-zinc-900 font-medium'
                    : 'border-transparent text-zinc-500 hover:text-zinc-700'
                }`}
              >
                {PROVIDER_LABELS[g.provider] || g.provider}
              </button>
            ))}
          </div>

          {group && (
            <ul className="space-y-1">
              <li>
                <label className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer hover:bg-zinc-50 ${disabled ? 'opacity-50' : ''}`}>
                  <input
                    type="radio"
                    name="voice-pick"
                    disabled={disabled}
                    checked={value?.provider === tab && !value?.voice}
                    onChange={() => { stop(); onChange({ provider: tab, voice: null }) }}
                  />
                  <span className="text-zinc-700">Let AI pick a {PROVIDER_LABELS[tab] || tab} voice</span>
                </label>
              </li>
              {group.voices.map((v) => {
                const key = `${group.provider}:${v.id}`
                const selected = value?.provider === group.provider && value?.voice === v.id
                return (
                  <li key={v.id} className={`flex items-center gap-2 px-2 py-1.5 rounded ${selected ? 'bg-emerald-50' : 'hover:bg-zinc-50'}`}>
                    <label className={`flex items-center gap-2 flex-1 min-w-0 text-xs cursor-pointer ${disabled ? 'opacity-50' : ''}`}>
                      <input
                        type="radio"
                        name="voice-pick"
                        disabled={disabled}
                        checked={selected}
                        onChange={() => onChange({ provider: group.provider, voice: v.id })}
                      />
                      <span className="min-w-0">
                        <span className="font-medium text-zinc-800">{v.name}</span>
                        {v.gender && <span className="text-zinc-400"> · {v.gender}</span>}
                        {v.tags?.includes('recommended') && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">Recommended</span>
                        )}
                        {v.custom && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">Custom</span>
                        )}
                        <span className="block text-zinc-500 truncate">{v.description}</span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => preview(group.provider, v.id)}
                      disabled={disabled || loadingKey === key}
                      aria-label={`${playingKey === key ? 'Stop' : 'Preview'} ${v.name}`}
                      className="shrink-0 w-14 py-1 text-[11px] rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                    >
                      {loadingKey === key ? '…' : playingKey === key ? '■ Stop' : '▶ Play'}
                    </button>
                    {errorKey === key && (
                      <span className="text-[11px] text-red-600 shrink-0">Preview failed</span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
