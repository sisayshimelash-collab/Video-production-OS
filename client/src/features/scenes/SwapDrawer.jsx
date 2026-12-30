import { createPortal } from 'react-dom'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Search, X, Check, Type, Film, ImageIcon, RefreshCw } from 'lucide-react'
import api from '../../lib/api'
import { SceneThumb } from './SceneThumb'
import { sourceLabel } from './sourceLabel'

function errMsg(err, fallback) {
  return err?.response?.data?.error?.message || fallback
}

function Candidate({ c, selected, onSelect }) {
  const videoRef = useRef(null)
  const isVideo = c.type === 'video'
  return (
    <button
      type="button"
      onClick={() => onSelect(c.id)}
      onMouseEnter={() => videoRef.current?.play().catch(() => {})}
      onMouseLeave={() => { if (videoRef.current) { videoRef.current.pause(); videoRef.current.currentTime = 0.5 } }}
      aria-pressed={selected}
      className={`group relative aspect-video overflow-hidden rounded-xl border text-left vp-lift ${selected ? 'border-violet-400 ring-2 ring-violet-500/60' : 'border-zinc-200'}`}
    >
      {isVideo ? (
        <video ref={videoRef} src={`${c.previewUrl}#t=0.5`} muted loop playsInline preload="metadata" className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <img src={c.previewUrl} alt={c.alt || ''} loading="lazy" className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
      )}
      <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
      <span className="absolute left-2 bottom-2 flex items-center gap-1.5 text-[10px] font-semibold text-white">
        {isVideo ? <Film size={12} /> : <ImageIcon size={12} />}
        {isVideo ? `Video${c.duration ? ` · ${Math.round(c.duration)}s` : ''}` : 'Photo'}
        <span className="opacity-70 capitalize">· {c.provider}</span>
      </span>
      {selected && (
        <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-violet-500 text-white shadow-lg vp-pop">
          <Check size={14} />
        </span>
      )}
    </button>
  )
}

/**
 * SwapDrawer — pick a different visual for one scene.
 * The server remembers the candidates it found; only an opaque id is sent back to choose one.
 */
export function SwapDrawer({ job, scene, shot = null, onClose, onStarted }) {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState(null)       // null = loading
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)

  const fetchCandidates = useCallback(async (q) => {
    try {
      const { data } = await api.get(`/jobs/${job.id}/scenes/${scene.index}/alternatives`, { params: { ...(q ? { q } : {}), ...(shot != null ? { shot } : {}) }, timeout: 60000 })
      setItems(data.candidates)
    } catch (err) {
      setItems([])
      setError(errMsg(err, 'Could not load alternatives.'))
    }
  }, [job.id, scene.index, shot])

  const load = useCallback((q) => {
    setItems(null)
    setError(null)
    setSelected(null)
    return fetchCandidates(q)
  }, [fetchCandidates])

  useEffect(() => {
    let cancelled = false
    api.get(`/jobs/${job.id}/scenes/${scene.index}/alternatives`, { params: shot != null ? { shot } : {}, timeout: 60000 })
      .then(({ data }) => { if (!cancelled) setItems(data.candidates) })
      .catch((err) => { if (!cancelled) { setItems([]); setError(errMsg(err, 'Could not load alternatives.')) } })
    return () => { cancelled = true }
  }, [job.id, scene.index, shot])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function submit(body) {
    setBusy(true)
    setError(null)
    try {
      await api.post(`/jobs/${job.id}/scenes/${scene.index}/swap`, shot != null && !body.mode ? { ...body, shot } : body)
      onStarted()
    } catch (err) {
      setError(errMsg(err, 'Could not start the swap.'))
      setBusy(false)
    }
  }

  const asset = shot != null ? scene.shots?.[shot]?.assets?.[0] : scene.assets?.[0]
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Change visual for scene ${scene.index + 1}`}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm vp-pop" onClick={onClose} />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-xl flex-col border-l border-zinc-200 bg-white shadow-2xl vp-drawer">
        <header className="flex items-start justify-between gap-4 border-b border-zinc-200 p-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-400">Scene {scene.index + 1}{shot != null ? ` · shot ${shot + 1}` : ''}</p>
            <h3 className="mt-1 text-lg font-semibold text-zinc-900">Change this visual</h3>
            <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{scene.text}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900" aria-label="Close"><X size={18} /></button>
        </header>

        <div className="flex gap-3 border-b border-zinc-200 p-5">
          <div className="w-32 shrink-0">
            <SceneThumb jobId={job.id} scene={scene} shot={shot} revision={job.videoRevision || 0} />
            <p className="mt-1.5 text-[10px] text-zinc-500">Now: {sourceLabel(asset)}</p>
          </div>
          <form className="flex-1" onSubmit={(e) => { e.preventDefault(); load(query.trim()) }}>
            <label className="text-xs font-medium text-zinc-600">Describe what you want to see</label>
            <div className="mt-1.5 flex gap-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                maxLength={120}
                placeholder="e.g. roman soldiers marching"
                className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm"
              />
              <button type="submit" className="vp-btn vp-btn-ghost vp-btn-sm" disabled={items === null}><Search size={14} /> Search</button>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">Leave empty to see the next best matches for this scene.</p>
          </form>
        </div>

        <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">
          {items === null && (
            <div className="grid grid-cols-2 gap-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="aspect-video rounded-xl vp-shimmer" />)}</div>
          )}
          {items && items.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              {items.map((c, i) => (
                <div key={c.id} className="vp-rise" style={{ '--d': `${i * 40}ms` }}>
                  <Candidate c={c} selected={selected === c.id} onSelect={setSelected} />
                </div>
              ))}
            </div>
          )}
          {items && items.length === 0 && !error && (
            <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500">
              No other matches found. Try describing the scene in different words, or use a title card.
            </div>
          )}
          {error && <p className="mt-3 rounded-lg border border-red-500/30 bg-red-50 px-3 py-2 text-xs text-red-600" role="alert">{error}</p>}
          {items && items.length > 0 && (
            <button onClick={() => load(query.trim())} className="mt-4 inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-900">
              <RefreshCw size={12} /> Refresh matches
            </button>
          )}
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-zinc-200 p-5">
          <button onClick={() => submit({ mode: 'card' })} disabled={busy} className="vp-btn vp-btn-ghost vp-btn-sm">
            <Type size={14} /> {shot != null ? 'Title card for whole scene' : 'Use a title card'}
          </button>
          <button onClick={() => submit({ candidateId: selected })} disabled={busy || !selected} className="vp-btn vp-btn-primary">
            {busy ? 'Starting…' : 'Use this visual'}
          </button>
        </footer>
      </aside>
    </div>,
    document.body
  )
}
