import { useState } from 'react'
import api from '../../lib/api'

const LENGTHS = [
  { id: 'short', label: 'Short (~1 min, vertical)', body: { format: 'short' } },
  { id: '3', label: '~3 min', body: { format: 'long', minutes: 3 } },
  { id: '5', label: '~5 min', body: { format: 'long', minutes: 5 } },
  { id: '8', label: '~8 min', body: { format: 'long', minutes: 8 } },
  { id: '12', label: '~12 min', body: { format: 'long', minutes: 12 } },
]

/**
 * TopicToScript — "no script yet?" helper. Writes a narration script from a
 * topic and hands it to the parent, which puts it in the editor for review.
 *
 * onGenerated: ({ script, title, description, tags, wordCount, estimatedSeconds }) => void
 */
export function TopicToScript({ onGenerated, disabled }) {
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState('')
  const [length, setLength] = useState('5')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function generate() {
    if (busy || topic.trim().length < 3) return
    setBusy(true)
    setError(null)
    try {
      const body = { topic: topic.trim(), ...LENGTHS.find((l) => l.id === length).body }
      const { data } = await api.post('/scripts/generate', body)
      onGenerated(data)
      setOpen(false)
    } catch (err) {
      setError(err?.response?.data?.error?.message || 'Could not write the script. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="text-xs text-zinc-500 hover:text-zinc-800 underline underline-offset-2 disabled:opacity-50"
      >
        No script yet? Write one from a topic
      </button>
    )
  }

  return (
    <div className="bg-zinc-50 border border-zinc-200 rounded-lg px-4 py-3 space-y-2">
      <div className="flex gap-2">
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); generate() } }}
          maxLength={300}
          disabled={busy || disabled}
          placeholder="e.g. Why the Roman Empire collapsed"
          className="flex-1 px-3 py-2 text-sm bg-white border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-zinc-400"
        />
        <select
          value={length}
          onChange={(e) => setLength(e.target.value)}
          disabled={busy || disabled}
          className="px-2 py-2 text-sm bg-white border border-zinc-200 rounded-md"
        >
          {LENGTHS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={generate}
          disabled={busy || disabled || topic.trim().length < 3}
          className="px-3 py-1.5 text-xs font-medium text-white bg-zinc-800 rounded-md disabled:opacity-40"
        >
          {busy ? 'Writing…' : 'Write script'}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="text-xs text-zinc-500">
          Cancel
        </button>
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
      <p className="text-[11px] text-zinc-400">
        You can edit the script before making the video. Check any facts or quotes — AI can be wrong.
      </p>
    </div>
  )
}
