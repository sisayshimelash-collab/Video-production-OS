import { useState, useEffect } from 'react'
import { createNichePrompt, fetchNichePrompts, activatePrompt } from '../../lib/api'

/**
 * PromptEditor - Modal for viewing and editing niche prompts
 */
export function PromptEditor({ niche, onClose, onSaved }) {
  const [prompts, setPrompts] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [newPromptText, setNewPromptText] = useState('')
  const [newPromptVersion, setNewPromptVersion] = useState('')
  const [newPromptNotes, setNewPromptNotes] = useState('')
  const [showNewPromptForm, setShowNewPromptForm] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    loadPrompts()
  }, [niche.id])

  async function loadPrompts() {
    try {
      setLoading(true)
      const data = await fetchNichePrompts(niche.id)
      setPrompts(data)
      setError(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleCreatePrompt(e) {
    e.preventDefault()
    
    if (!newPromptText.trim() || !newPromptVersion.trim()) {
      setError('Prompt text and version are required')
      return
    }

    if (newPromptText.length > 6000) {
      setError('Prompt text exceeds maximum length (6000 characters)')
      return
    }

    try {
      setSaving(true)
      setError(null)
      
      await createNichePrompt(niche.id, {
        promptText: newPromptText.trim(),
        version: newPromptVersion.trim(),
        notes: newPromptNotes.trim() || null
      })
      
      // Reload prompts
      await loadPrompts()
      
      // Reset form
      setNewPromptText('')
      setNewPromptVersion('')
      setNewPromptNotes('')
      setShowNewPromptForm(false)
      
      if (onSaved) onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleActivatePrompt(promptId) {
    try {
      await activatePrompt(niche.id, promptId)
      await loadPrompts()
      if (onSaved) onSaved()
    } catch (err) {
      setError(err.message)
    }
  }

  function handleEditExisting(prompt) {
    setNewPromptText(prompt.promptText)
    setNewPromptVersion(prompt.version + '-edit')
    setNewPromptNotes(`Based on ${prompt.version}`)
    setShowNewPromptForm(true)
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-zinc-200">
          <div>
            <h2 className="text-xl font-semibold text-zinc-800">
              {niche.icon} {niche.name} - Prompt Management
            </h2>
            <p className="text-sm text-zinc-500 mt-1">
              Manage AI prompts for keyword generation
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm text-red-600">{error}</p>
            </div>
          )}

          {loading ? (
            <div className="text-center py-8">
              <div className="text-sm text-zinc-400">Loading prompts...</div>
            </div>
          ) : (
            <>
              {/* Existing prompts */}
              <div>
                <h3 className="text-sm font-semibold text-zinc-700 mb-3">
                  Prompt Versions ({prompts.length})
                </h3>
                
                {prompts.length === 0 ? (
                  <div className="text-center py-8 bg-zinc-50 rounded-lg">
                    <p className="text-sm text-zinc-400 mb-4">No prompts yet</p>
                    <button
                      onClick={() => setShowNewPromptForm(true)}
                      className="px-4 py-2 text-sm font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700"
                    >
                      Create First Prompt
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {prompts.map(prompt => (
                      <PromptVersionCard
                        key={prompt.id}
                        prompt={prompt}
                        onActivate={() => handleActivatePrompt(prompt.id)}
                        onEdit={() => handleEditExisting(prompt)}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* New prompt form */}
              {prompts.length > 0 && !showNewPromptForm && (
                <button
                  onClick={() => setShowNewPromptForm(true)}
                  className="w-full px-4 py-2 text-sm font-medium text-purple-600 bg-purple-50 rounded-lg hover:bg-purple-100 transition-colors"
                >
                  + Create New Prompt Version
                </button>
              )}

              {showNewPromptForm && (
                <form onSubmit={handleCreatePrompt} className="space-y-4 p-4 bg-purple-50 border border-purple-200 rounded-lg">
                  <h4 className="font-semibold text-zinc-800">New Prompt Version</h4>
                  
                  {/* Version */}
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Version Name *
                    </label>
                    <input
                      type="text"
                      value={newPromptVersion}
                      onChange={(e) => setNewPromptVersion(e.target.value)}
                      placeholder="e.g., v1.1, v2.0-improved"
                      required
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-400"
                    />
                  </div>

                  {/* Prompt text */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-zinc-700">
                        Prompt Instructions *
                      </label>
                      <span className={`text-xs font-medium ${
                        newPromptText.length > 6000 
                          ? 'text-red-600' 
                          : newPromptText.length > 5500 
                          ? 'text-orange-600' 
                          : 'text-zinc-500'
                      }`}>
                        {newPromptText.length} / 6000 characters
                      </span>
                    </div>
                    <textarea
                      value={newPromptText}
                      onChange={(e) => setNewPromptText(e.target.value)}
                      placeholder="Enter custom AI prompt for keyword generation..."
                      required
                      rows={12}
                      maxLength={6000}
                      className={`w-full px-3 py-2 text-sm font-mono border rounded-lg focus:outline-none focus:ring-2 resize-y ${
                        newPromptText.length > 6000
                          ? 'border-red-300 focus:ring-red-500'
                          : 'border-zinc-300 focus:ring-purple-400'
                      }`}
                    />
                    {newPromptText.length > 6000 && (
                      <p className="mt-1 text-xs text-red-600">
                        ⚠️ Prompt exceeds maximum length (6000 characters)
                      </p>
                    )}
                    {newPromptText.length > 5500 && newPromptText.length <= 6000 && (
                      <p className="mt-1 text-xs text-orange-600">
                        ⚠️ Approaching maximum length
                      </p>
                    )}
                    <p className="text-xs text-zinc-500 mt-1">
                      This prompt will be used by Gemini AI to generate keywords for this niche
                    </p>
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      Notes (optional)
                    </label>
                    <input
                      type="text"
                      value={newPromptNotes}
                      onChange={(e) => setNewPromptNotes(e.target.value)}
                      placeholder="e.g., Fixed people keyword issue"
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-400"
                    />
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setShowNewPromptForm(false)}
                      className="px-4 py-2 text-sm font-medium text-zinc-600 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50"
                      disabled={saving}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-sm font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700 disabled:opacity-50"
                      disabled={saving}
                    >
                      {saving ? 'Saving...' : 'Create & Activate'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * PromptVersionCard - Individual prompt version display
 */
function PromptVersionCard({ prompt, onActivate, onEdit }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={`border rounded-lg p-4 ${prompt.isActive ? 'border-purple-500 bg-purple-50' : 'border-zinc-200 bg-white'}`}>
      {/* Header */}
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h4 className="font-semibold text-zinc-800">{prompt.version}</h4>
            {prompt.isActive && (
              <span className="px-2 py-0.5 text-xs font-medium text-purple-600 bg-purple-100 rounded">
                ACTIVE
              </span>
            )}
          </div>
          {prompt.notes && (
            <p className="text-xs text-zinc-500 mt-1">{prompt.notes}</p>
          )}
        </div>
        <div className="flex gap-1">
          <button
            onClick={onEdit}
            className="p-1.5 text-zinc-400 hover:text-purple-600 hover:bg-purple-50 rounded transition-colors"
            title="Use as template"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </button>
          {!prompt.isActive && (
            <button
              onClick={onActivate}
              className="px-3 py-1 text-xs font-medium text-purple-600 bg-purple-100 rounded hover:bg-purple-200 transition-colors"
            >
              Activate
            </button>
          )}
        </div>
      </div>

      {/* Metadata */}
      <div className="flex items-center gap-4 text-xs text-zinc-500 mb-2">
        <span>Created: {new Date(prompt.createdAt).toLocaleDateString()}</span>
        <span>Updated: {new Date(prompt.updatedAt).toLocaleDateString()}</span>
        <span>{prompt.promptText.length} characters</span>
      </div>

      {/* Prompt preview/full */}
      <div className="mt-3">
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-xs font-medium text-purple-600 hover:text-purple-700 mb-2"
        >
          {expanded ? '▼ Hide prompt' : '▶ Show prompt'}
        </button>
        
        {expanded ? (
          <pre className="text-xs font-mono bg-zinc-50 p-3 rounded border border-zinc-200 overflow-x-auto whitespace-pre-wrap">
            {prompt.promptText}
          </pre>
        ) : (
          <p className="text-xs text-zinc-600 line-clamp-2">
            {prompt.promptText}
          </p>
        )}
      </div>
    </div>
  )
}

