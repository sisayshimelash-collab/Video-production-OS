import { useState, useEffect } from 'react'
import { createContentItem, updateContentItem, fetchMusic } from '../../lib/api'

/**
 * ContentForm - Create or edit content item
 */
export function ContentForm({ nicheId, pillarId, pillars, item, onSave, onCancel }) {
  const isEdit = !!item

  const [title, setTitle] = useState(item?.title || '')
  const [description, setDescription] = useState(item?.description || '')
  const [script, setScript] = useState(item?.script || '')
  const [selectedPillarId, setSelectedPillarId] = useState(pillarId || item?.pillarId || '')
  const [customMusicId, setCustomMusicId] = useState(item?.customMusicId || null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  
  // Music library
  const [musicTracks, setMusicTracks] = useState([])
  const [loadingMusic, setLoadingMusic] = useState(false)
  
  useEffect(() => {
    loadMusicLibrary()
  }, [])
  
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

  const canSubmit = title.trim().length > 0

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return

    setSubmitting(true)
    setError(null)

    try {
      const data = {
        title: title.trim(),
        description: description.trim() || null,
        script: script.trim() || null,
        pillarId: selectedPillarId || null,
        customMusicId: customMusicId || null
      }

      if (isEdit) {
        await updateContentItem(item.id, data)
      } else {
        await createContentItem({
          nicheId,
          ...data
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
      <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-zinc-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-zinc-800">
            {isEdit ? 'Edit Video Idea' : 'Add Video Idea'}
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

          {/* Title */}
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1">
              Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 5 Morning Habits for Better Focus"
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
            <p className="mt-1 text-xs text-zinc-500">
              Give your video idea a clear, descriptive title
            </p>
          </div>

          {/* Pillar Selection */}
          {pillars && pillars.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-zinc-700 mb-1">
                Pillar (optional)
              </label>
              <select
                value={selectedPillarId}
                onChange={(e) => setSelectedPillarId(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">No pillar (ungrouped)</option>
                {pillars.map((pillar) => (
                  <option key={pillar.id} value={pillar.id}>
                    {pillar.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-zinc-500">
                Organize this idea under a content pillar
              </p>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1">
              Description (optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of what this video will cover..."
              rows={3}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
            <p className="mt-1 text-xs text-zinc-500">
              Add notes or a summary to remember what this video is about
            </p>
          </div>

          {/* Script */}
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1 flex items-center justify-between">
              <span>Script (optional)</span>
              <span className="text-xs font-normal text-zinc-500">
                {script.length} characters
              </span>
            </label>
            <textarea
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Write your full video script here... You can add this later if you're not ready yet."
              rows={12}
              className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
            <p className="mt-1 text-xs text-zinc-500">
              💡 Tip: You can save the idea first and add the script later. The "Generate Video" button will appear once you add a script.
            </p>
          </div>

          {/* Custom Music Override */}
          <div className="border-t border-zinc-200 pt-4">
            <label className="block text-sm font-medium text-zinc-700 mb-1">
              Custom Music (optional)
            </label>
            <select
              value={customMusicId || ''}
              onChange={(e) => setCustomMusicId(e.target.value ? parseInt(e.target.value) : null)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Use niche default music</option>
              {musicTracks.map(track => (
                <option key={track.id} value={track.id}>
                  {track.name} ({track.mood} • {Math.floor(track.durationSeconds / 60)}:{Math.floor(track.durationSeconds % 60).toString().padStart(2, '0')})
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-zinc-500">
              Override the default niche music for this specific video
            </p>
            {loadingMusic && (
              <p className="mt-1 text-xs text-zinc-500">Loading music library...</p>
            )}
            {!loadingMusic && musicTracks.length === 0 && (
              <p className="mt-1 text-xs text-blue-600">
                💡 Upload music in Settings → Music Library
              </p>
            )}
          </div>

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
              {submitting ? 'Saving...' : (isEdit ? 'Save Changes' : 'Add Idea')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
