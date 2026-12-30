import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../../lib/api'

const LENGTHS = [
  { id: 'short', label: 'Shorts (~1 min)', body: { format: 'short' } },
  { id: '3', label: '~3 min', body: { format: 'long', minutes: 3 } },
  { id: '5', label: '~5 min', body: { format: 'long', minutes: 5 } },
  { id: '8', label: '~8 min', body: { format: 'long', minutes: 8 } },
]

const STATUS_STYLE = {
  queued: 'bg-zinc-100 text-zinc-600',
  writing_script: 'bg-blue-50 text-blue-700',
  running: 'bg-blue-50 text-blue-700',
  complete: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
  cancelled: 'bg-zinc-100 text-zinc-400',
}
const STATUS_LABEL = { writing_script: 'writing script', running: 'rendering' }
const OPEN = ['queued', 'running']

function apiError(err, fallback) {
  return err?.response?.data?.error?.message || fallback
}

/**
 * BatchQueue — queue many videos at once (one topic per line); the server
 * writes each script, renders them in turn and keeps going if one fails.
 */
export function BatchQueue({ onOpenJob }) {
  const [topics, setTopics] = useState('')
  const [length, setLength] = useState('5')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [batches, setBatches] = useState([])
  const [open, setOpen] = useState(null)       // expanded batch (full record)
  const timer = useRef(null)

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get('/batches')
      setBatches(data)
      return data
    } catch { return [] }
  }, [])

  const loadOpen = useCallback(async (id) => {
    try {
      const { data } = await api.get(`/batches/${id}`)
      setOpen(data)
    } catch { /* ignore */ }
  }, [])

  // Poll while anything is active.
  useEffect(() => {
    let stop = false
    async function tick() {
      const list = await refresh()
      if (stop) return
      if (open) await loadOpen(open.id)
      const active = list.some((b) => OPEN.includes(b.status))
      timer.current = setTimeout(tick, active ? 4000 : 15000)
    }
    tick()
    return () => { stop = true; clearTimeout(timer.current) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id])

  const lines = topics.split('\n').map((t) => t.trim()).filter(Boolean)

  async function submit(e) {
    e.preventDefault()
    if (!lines.length || busy) return
    setBusy(true)
    setError(null)
    try {
      const lengthBody = LENGTHS.find((l) => l.id === length).body // applies to every topic
      const body = { name: name.trim() || undefined, items: lines.map((topic) => ({ topic, ...lengthBody })) }
      const { data } = await api.post('/batches', body)
      setTopics('')
      setName('')
      await refresh()
      setOpen(data)
    } catch (err) {
      setError(apiError(err, 'Could not queue the batch.'))
    } finally {
      setBusy(false)
    }
  }

  async function act(path, reloadId) {
    try { await api.post(path, {}) } catch (err) { setError(apiError(err, 'Action failed.')) }
    await refresh()
    if (reloadId) await loadOpen(reloadId)
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="bg-white border border-zinc-200 rounded-lg p-4 space-y-3">
        <h2 className="text-sm font-semibold text-zinc-800">Queue a batch</h2>
        <p className="text-xs text-zinc-500">One topic per line. Each becomes a finished video with title, description and thumbnail. Videos render one at a time.</p>
        <textarea
          value={topics}
          onChange={(e) => setTopics(e.target.value)}
          rows={6}
          maxLength={20000}
          placeholder={'Why the Roman Empire collapsed\nHow black holes form\nThe Great Fire of London'}
          className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-zinc-400"
        />
        <div className="flex flex-wrap items-center gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Batch name (optional)"
            className="px-3 py-2 text-sm bg-white border border-zinc-200 rounded-md" />
          <select value={length} onChange={(e) => setLength(e.target.value)} className="px-2 py-2 text-sm bg-white border border-zinc-200 rounded-md">
            {LENGTHS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
          <button type="submit" disabled={busy || !lines.length || lines.length > 50}
            className="px-4 py-2 text-sm font-medium text-white bg-zinc-800 rounded-md disabled:opacity-40">
            {busy ? 'Queuing…' : `Queue ${lines.length || ''} video${lines.length === 1 ? '' : 's'}`}
          </button>
          {lines.length > 50 && <span className="text-xs text-red-600">Max 50 per batch</span>}
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </form>

      <div className="space-y-2">
        {batches.length === 0 && <p className="text-xs text-zinc-400">No batches yet.</p>}
        {batches.map((b) => (
          <div key={b.id} className="bg-white border border-zinc-200 rounded-lg">
            <button type="button" onClick={() => (open?.id === b.id ? setOpen(null) : loadOpen(b.id))}
              className="w-full flex items-center justify-between px-4 py-3 text-left">
              <span className="text-sm text-zinc-800">{b.name || `Batch of ${b.total}`}
                <span className="ml-2 text-xs text-zinc-400">{new Date(b.createdAt).toLocaleString()}</span></span>
              <span className="text-xs text-zinc-500">
                {b.counts.complete || 0}/{b.total} done{b.counts.failed ? ` · ${b.counts.failed} failed` : ''} · {b.status}
              </span>
            </button>
            {open?.id === b.id && (
              <div className="border-t border-zinc-100 px-4 py-3 space-y-2">
                <ul className="space-y-1.5">
                  {open.items.map((it) => (
                    <li key={it.index} className="flex items-center gap-2 text-xs">
                      <span className={`px-2 py-0.5 rounded ${STATUS_STYLE[it.status] || ''}`}>{STATUS_LABEL[it.status] || it.status}</span>
                      <span className="flex-1 truncate text-zinc-700">{it.title || it.topic || 'Pasted script'}</span>
                      {it.error && <span className="text-red-600 truncate max-w-[40%]" title={it.error}>{it.error}</span>}
                      {it.status === 'complete' && it.jobId && onOpenJob && (
                        <button type="button" onClick={() => onOpenJob(it.jobId)} className="text-zinc-500 hover:text-zinc-900 underline">Open</button>
                      )}
                      {(it.status === 'failed' || it.status === 'cancelled') && (
                        <button type="button" onClick={() => act(`/batches/${b.id}/items/${it.index}/retry`, b.id)} className="text-zinc-500 hover:text-zinc-900 underline">Retry</button>
                      )}
                    </li>
                  ))}
                </ul>
                {OPEN.includes(b.status) && (
                  <button type="button" onClick={() => act(`/batches/${b.id}/cancel`, b.id)} className="text-xs text-red-600 underline">
                    Cancel remaining (a video already rendering will finish)
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
