import { useState, useEffect } from 'react'
import { fetchVoices, createVoice, updateVoice, deleteVoice } from '../../lib/api'

/**
 * VoiceManagement - Manage custom TTS voices
 */
export function VoiceManagement() {
  const [voices, setVoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [editingVoice, setEditingVoice] = useState(null)
  const [formData, setFormData] = useState({
    name: '',
    voiceId: '',
    provider: 'fish-audio',
    description: ''
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadVoices()
  }, [])

  async function loadVoices() {
    try {
      setLoading(true)
      setError(null)
      const data = await fetchVoices()
      setVoices(data.voices || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function handleAdd() {
    setEditingVoice(null)
    setFormData({
      name: '',
      voiceId: '',
      provider: 'fish-audio',
      description: ''
    })
    setShowForm(true)
  }

  function handleEdit(voice) {
    setEditingVoice(voice)
    setFormData({
      name: voice.name,
      voiceId: voice.voiceId,
      provider: voice.provider,
      description: voice.description || ''
    })
    setShowForm(true)
  }

  function handleCancel() {
    setShowForm(false)
    setEditingVoice(null)
    setFormData({
      name: '',
      voiceId: '',
      provider: 'fish-audio',
      description: ''
    })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    
    try {
      setSaving(true)
      setError(null)

      if (editingVoice) {
        await updateVoice(editingVoice.id, formData)
      } else {
        await createVoice(formData)
      }

      await loadVoices()
      handleCancel()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id) {
    if (!confirm('Delete this custom voice? This cannot be undone.')) {
      return
    }

    try {
      setError(null)
      await deleteVoice(id)
      await loadVoices()
    } catch (err) {
      setError(err.message)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-sm text-zinc-500">Loading voices...</div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold text-zinc-800">Custom Voices</h2>
          <p className="text-sm text-zinc-600 mt-1">
            Add your Fish Audio voice IDs to use in niches
          </p>
        </div>
        <button
          onClick={handleAdd}
          className="px-4 py-2 text-sm font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700 transition-colors"
        >
          + Add Voice
        </button>
      </div>

      {/* Error Message */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-red-600 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-red-800 mb-1">Error</h3>
              <p className="text-sm text-red-700">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-auto">
            <div className="p-6 space-y-4">
              <h3 className="text-lg font-semibold text-zinc-800">
                {editingVoice ? 'Edit Custom Voice' : 'Add Custom Voice'}
              </h3>

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Voice Name */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Voice Name *
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g., Morgan Freeman Clone"
                    required
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <p className="text-xs text-zinc-500 mt-1">
                    Display name for this voice
                  </p>
                </div>

                {/* Voice ID */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Fish Audio Voice ID *
                  </label>
                  <input
                    type="text"
                    value={formData.voiceId}
                    onChange={(e) => setFormData({ ...formData, voiceId: e.target.value })}
                    placeholder="e.g., 0327fdb5da9e4fd782899a8058c8ae2b"
                    required
                    className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <p className="text-xs text-zinc-500 mt-1">
                    Get this from your Fish Audio dashboard
                  </p>
                </div>

                {/* Provider (future-proofing) */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Provider
                  </label>
                  <select
                    value={formData.provider}
                    onChange={(e) => setFormData({ ...formData, provider: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="fish-audio">Fish Audio</option>
                    <option value="edge-tts">Edge TTS</option>
                  </select>
                </div>

                {/* Description */}
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">
                    Description (optional)
                  </label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="e.g., Deep male narrator, good for documentaries"
                    rows={3}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                {/* Buttons */}
                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 px-4 py-2 text-sm font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors"
                  >
                    {saving ? 'Saving...' : editingVoice ? 'Update Voice' : 'Add Voice'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={saving}
                    className="flex-1 px-4 py-2 text-sm font-medium text-zinc-600 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 disabled:opacity-50 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Voices List */}
      {voices.length === 0 ? (
        <div className="text-center py-12 bg-zinc-50 rounded-lg border border-zinc-200">
          <div className="text-4xl mb-3">🎤</div>
          <p className="text-sm text-zinc-600 mb-4">No custom voices yet</p>
          <button
            onClick={handleAdd}
            className="px-4 py-2 text-sm font-medium text-purple-600 hover:text-purple-700 transition-colors"
          >
            Add your first voice
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {voices.map((voice) => (
            <div
              key={voice.id}
              className="bg-white border border-zinc-200 rounded-lg p-4 hover:shadow-md transition-shadow"
            >
              {/* Voice Header */}
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-zinc-800 mb-1">
                    {voice.name}
                  </h3>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-xs font-medium bg-purple-100 text-purple-700 rounded">
                      {voice.provider}
                    </span>
                  </div>
                </div>
              </div>

              {/* Voice ID */}
              <div className="mb-3">
                <p className="text-xs text-zinc-500 mb-1">Voice ID:</p>
                <p className="text-xs font-mono text-zinc-700 bg-zinc-50 px-2 py-1 rounded border border-zinc-200 break-all">
                  {voice.voiceId}
                </p>
              </div>

              {/* Description */}
              {voice.description && (
                <p className="text-xs text-zinc-600 mb-3">
                  {voice.description}
                </p>
              )}

              {/* Actions */}
              <div className="flex gap-2 pt-3 border-t border-zinc-100">
                <button
                  onClick={() => handleEdit(voice)}
                  className="flex-1 px-3 py-1.5 text-xs font-medium text-zinc-600 bg-zinc-50 rounded hover:bg-zinc-100 transition-colors"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(voice.id)}
                  className="flex-1 px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100 transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Info Box */}
      <div className="flex items-start gap-3 p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <svg className="w-5 h-5 text-blue-600 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <div className="flex-1 text-sm text-blue-700">
          <p className="font-medium mb-1">💡 How to use custom voices:</p>
          <ol className="list-decimal ml-4 space-y-1">
            <li>Get your voice ID from Fish Audio dashboard</li>
            <li>Add it here with a memorable name</li>
            <li>Go to <strong>Niches</strong> tab and edit your niche</li>
            <li>Select your custom voice from the dropdown</li>
            <li>Create videos and they'll use your custom voice!</li>
          </ol>
        </div>
      </div>
    </div>
  )
}
