import { useState, useEffect } from 'react'
import { fetchNiches, deleteNiche } from '../../lib/api'

/**
 * NicheList - Display all niches with edit/delete actions
 */
export function NicheList({ onEdit, onCreateNew, onManagePrompt }) {
  const [niches, setNiches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    loadNiches()
  }, [])

  async function loadNiches() {
    try {
      setLoading(true)
      const data = await fetchNiches()
      setNiches(data)
      setError(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleDelete(id, name) {
    if (!confirm(`Delete niche "${name}"? This will remove all associated prompts.`)) {
      return
    }

    try {
      await deleteNiche(id)
      setNiches(niches.filter(n => n.id !== id))
    } catch (err) {
      alert(`Failed to delete: ${err.message}`)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-sm text-zinc-400">Loading niches...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
        <p className="text-sm text-red-600">Failed to load niches: {error}</p>
        <button
          onClick={loadNiches}
          className="mt-2 text-xs text-red-600 underline"
        >
          Retry
        </button>
      </div>
    )
  }

  if (niches.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-zinc-400 mb-4">No niches yet</p>
        <button
          onClick={onCreateNew}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          Create First Niche
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-800">
          Niches & Channels ({niches.length})
        </h2>
        <button
          onClick={onCreateNew}
          className="px-3 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          + Add Niche
        </button>
      </div>

      {/* Niche cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {niches.map(niche => (
          <NicheCard
            key={niche.id}
            niche={niche}
            onEdit={() => onEdit(niche)}
            onDelete={() => handleDelete(niche.id, niche.name)}
            onManagePrompt={() => onManagePrompt(niche)}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * NicheCard - Individual niche display card
 */
function NicheCard({ niche, onEdit, onDelete, onManagePrompt }) {
  const voiceDisplay = niche.voiceProvider === 'fish-audio'
    ? `Fish Audio (${niche.voiceReferenceId?.slice(0, 8)}...)`
    : `Edge TTS (${niche.voiceName})`

  return (
    <div className="bg-white border border-zinc-200 rounded-lg p-4 hover:border-zinc-300 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{niche.icon}</span>
          <h3 className="font-semibold text-zinc-800">{niche.name}</h3>
        </div>
        <div className="flex gap-1">
          <button
            onClick={onEdit}
            className="p-1.5 text-zinc-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
            title="Edit niche"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
            title="Delete niche"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Description */}
      <p className="text-xs text-zinc-600 mb-3 line-clamp-2">
        {niche.description}
      </p>

      {/* Voice info */}
      <div className="flex items-center gap-2 p-2 bg-zinc-50 rounded text-xs mb-2">
        <svg className="w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
        </svg>
        <span className="text-zinc-600 truncate">{voiceDisplay}</span>
      </div>

      {/* Prompt info */}
      {niche.activePrompt && (
        <div className="pt-2 border-t border-zinc-100">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-zinc-400">Prompt: {niche.activePrompt.version}</span>
            <span className="text-zinc-400">
              {new Date(niche.activePrompt.updatedAt).toLocaleDateString()}
            </span>
          </div>
          <button
            onClick={onManagePrompt}
            className="w-full px-3 py-1.5 text-xs font-medium text-purple-600 bg-purple-50 rounded hover:bg-purple-100 transition-colors"
          >
            📝 Manage Prompt
          </button>
        </div>
      )}
    </div>
  )
}
