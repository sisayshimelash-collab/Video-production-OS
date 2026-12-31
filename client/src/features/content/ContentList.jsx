import { useState, useEffect } from 'react'
import { 
  fetchContent,
  fetchPillars,
  toggleContentCompletion, 
  deleteContentItem,
  generateFromContent,
  createPillar,
  deletePillar
} from '../../lib/api'
import { ContentForm } from './ContentForm'

/**
 * ContentList - List of content items for a specific niche, organized by pillars
 */
export function ContentList({ nicheId, niche, onBack, onUpdate }) {
  const [items, setItems] = useState([])
  const [pillars, setPillars] = useState([])
  const [expandedPillars, setExpandedPillars] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [showPillarForm, setShowPillarForm] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [selectedPillarId, setSelectedPillarId] = useState(null)
  const [generating, setGenerating] = useState({})
  const [newPillarName, setNewPillarName] = useState('')
  const [newPillarDescription, setNewPillarDescription] = useState('')

  useEffect(() => {
    loadData()
  }, [nicheId])

  async function loadData() {
    try {
      setLoading(true)
      setError(null)
      
      const [itemsData, pillarsData] = await Promise.all([
        fetchContent(nicheId),
        fetchPillars(nicheId)
      ])
      
      setItems(itemsData.items || [])
      setPillars(pillarsData.pillars || [])
      
      // Auto-expand pillars with content
      const expanded = {}
      pillarsData.pillars?.forEach(p => {
        if (p.contentCount > 0) {
          expanded[p.id] = true
        }
      })
      setExpandedPillars(expanded)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function handleAddIdea(pillarId = null) {
    setEditingItem(null)
    setSelectedPillarId(pillarId)
    setShowForm(true)
  }

  function handleEdit(item) {
    setEditingItem(item)
    setSelectedPillarId(item.pillarId)
    setShowForm(true)
  }

  function handleCloseForm() {
    setShowForm(false)
    setEditingItem(null)
    setSelectedPillarId(null)
  }

  async function handleSave() {
    await loadData()
    await onUpdate()
    handleCloseForm()
  }

  async function handleToggle(id) {
    try {
      await toggleContentCompletion(id)
      await loadData()
      await onUpdate()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDelete(id, title) {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) {
      return
    }

    try {
      await deleteContentItem(id)
      await loadData()
      await onUpdate()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleGenerate(id, title) {
    try {
      setGenerating({ ...generating, [id]: true })
      setError(null)
      
      const result = await generateFromContent(id)
      
      alert(`✅ Video generation started!\n\nJob ID: ${result.job.id}\nTitle: ${title}\n\nIt will appear in the Library tab when it is ready.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setGenerating({ ...generating, [id]: false })
    }
  }

  function togglePillar(pillarId) {
    setExpandedPillars(prev => ({
      ...prev,
      [pillarId]: !prev[pillarId]
    }))
  }

  async function handleAddPillar() {
    if (!newPillarName.trim()) return
    
    try {
      await createPillar({
        nicheId,
        name: newPillarName.trim(),
        description: newPillarDescription.trim() || null
      })
      
      setNewPillarName('')
      setNewPillarDescription('')
      setShowPillarForm(false)
      await loadData()
      await onUpdate()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDeletePillar(pillarId, pillarName) {
    if (!confirm(`Delete pillar "${pillarName}"? Content items will remain but will be ungrouped.`)) {
      return
    }
    
    try {
      await deletePillar(pillarId)
      await loadData()
      await onUpdate()
    } catch (err) {
      setError(err.message)
    }
  }

  // Group items by pillar
  const itemsByPillar = items.reduce((acc, item) => {
    const key = item.pillarId || 'none'
    if (!acc[key]) acc[key] = []
    acc[key].push(item)
    return acc
  }, {})

  const ungroupedItems = itemsByPillar['none'] || []

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-sm text-zinc-500">Loading content...</div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header with Back Button */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 text-zinc-600 hover:bg-zinc-100 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div>
            <h2 className="text-xl font-bold text-zinc-800">
              {niche?.icon} {niche?.name}
            </h2>
            <p className="text-sm text-zinc-600">
              {pillars.length} {pillars.length === 1 ? 'pillar' : 'pillars'} • {items.length} {items.length === 1 ? 'idea' : 'ideas'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowPillarForm(true)}
            className="px-3 py-2 text-sm font-medium text-zinc-600 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors"
          >
            + Add Pillar
          </button>
          <button
            onClick={() => handleAddIdea()}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
          >
            + Add Idea
          </button>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {/* Add Pillar Form */}
      {showPillarForm && (
        <div className="bg-white border border-zinc-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-zinc-800 mb-3">Add New Pillar</h3>
          <div className="space-y-3">
            <div>
              <input
                type="text"
                value={newPillarName}
                onChange={(e) => setNewPillarName(e.target.value)}
                placeholder="Pillar name (e.g., Mental Models)"
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <textarea
                value={newPillarDescription}
                onChange={(e) => setNewPillarDescription(e.target.value)}
                placeholder="Description (optional)"
                rows={2}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleAddPillar}
                disabled={!newPillarName.trim()}
                className="px-3 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                Add Pillar
              </button>
              <button
                onClick={() => {
                  setShowPillarForm(false)
                  setNewPillarName('')
                  setNewPillarDescription('')
                }}
                className="px-3 py-1.5 text-sm font-medium text-zinc-600 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Content Form Modal */}
      {showForm && (
        <ContentForm
          nicheId={nicheId}
          pillarId={selectedPillarId}
          pillars={pillars}
          item={editingItem}
          onSave={handleSave}
          onCancel={handleCloseForm}
        />
      )}

      {/* Pillars with Content */}
      <div className="space-y-3">
        {pillars.map((pillar) => {
          const pillarItems = itemsByPillar[pillar.id] || []
          const isExpanded = expandedPillars[pillar.id]
          
          return (
            <div key={pillar.id} className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
              {/* Pillar Header */}
              <div className="flex items-center justify-between p-4 bg-zinc-50 border-b border-zinc-200">
                <button
                  onClick={() => togglePillar(pillar.id)}
                  className="flex-1 flex items-center gap-3 text-left"
                >
                  <svg
                    className={`w-5 h-5 text-zinc-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  <div className="flex-1">
                    <h3 className="text-sm font-semibold text-zinc-800">{pillar.name}</h3>
                    {pillar.description && (
                      <p className="text-xs text-zinc-500 mt-0.5">{pillar.description}</p>
                    )}
                  </div>
                  <span className="text-xs text-zinc-500">
                    {pillarItems.length} {pillarItems.length === 1 ? 'idea' : 'ideas'}
                  </span>
                </button>
                <div className="flex gap-1 ml-3">
                  <button
                    onClick={() => handleAddIdea(pillar.id)}
                    className="p-1.5 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                    title="Add idea to this pillar"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                  </button>
                  <button
                    onClick={() => handleDeletePillar(pillar.id, pillar.name)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded transition-colors"
                    title="Delete pillar"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Pillar Content Items */}
              {isExpanded && (
                <div className="p-3 space-y-2">
                  {pillarItems.length === 0 ? (
                    <div className="text-center py-6 text-sm text-zinc-500">
                      No ideas in this pillar yet
                    </div>
                  ) : (
                    pillarItems.map((item) => (
                      <ContentItem
                        key={item.id}
                        item={item}
                        generating={generating[item.id]}
                        onToggle={() => handleToggle(item.id)}
                        onEdit={() => handleEdit(item)}
                        onDelete={() => handleDelete(item.id, item.title)}
                        onGenerate={() => handleGenerate(item.id, item.title)}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          )
        })}

        {/* Ungrouped Content */}
        {ungroupedItems.length > 0 && (
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="p-4 bg-zinc-50 border-b border-zinc-200">
              <h3 className="text-sm font-semibold text-zinc-600">
                Ungrouped Ideas ({ungroupedItems.length})
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                These ideas don't belong to any pillar yet
              </p>
            </div>
            <div className="p-3 space-y-2">
              {ungroupedItems.map((item) => (
                <ContentItem
                  key={item.id}
                  item={item}
                  generating={generating[item.id]}
                  onToggle={() => handleToggle(item.id)}
                  onEdit={() => handleEdit(item)}
                  onDelete={() => handleDelete(item.id, item.title)}
                  onGenerate={() => handleGenerate(item.id, item.title)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Empty State */}
        {pillars.length === 0 && items.length === 0 && (
          <div className="text-center py-12 bg-zinc-50 rounded-lg border border-zinc-200">
            <div className="text-4xl mb-3">📁</div>
            <p className="text-sm text-zinc-600 mb-4">No pillars or ideas yet</p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => setShowPillarForm(true)}
                className="px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 transition-colors"
              >
                Add your first pillar
              </button>
              <span className="text-zinc-400">or</span>
              <button
                onClick={() => handleAddIdea()}
                className="px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 transition-colors"
              >
                Add an idea
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// Content Item Component
function ContentItem({ item, generating, onToggle, onEdit, onDelete, onGenerate }) {
  return (
    <div
      className={`border rounded-lg p-3 transition-all ${
        item.isCompleted 
          ? 'border-green-200 bg-green-50/30' 
          : 'border-zinc-200 hover:shadow-sm'
      }`}
    >
      <div className="flex items-start gap-3 mb-2">
        {/* Checkbox */}
        <button
          onClick={onToggle}
          className={`mt-0.5 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
            item.isCompleted
              ? 'bg-green-500 border-green-500'
              : 'border-zinc-300 hover:border-zinc-400'
          }`}
        >
          {item.isCompleted && (
            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <h4 className={`text-sm font-semibold mb-1 ${
            item.isCompleted ? 'text-zinc-500 line-through' : 'text-zinc-800'
          }`}>
            {item.title}
          </h4>
          {item.description && (
            <p className="text-xs text-zinc-600 mb-2">
              {item.description}
            </p>
          )}
          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span>
              {item.script ? '📄 Script ready' : '📝 No script yet'}
            </span>
            <span>•</span>
            <span>
              {new Date(item.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-1">
          <button
            onClick={onEdit}
            className="p-1.5 text-zinc-600 hover:bg-zinc-100 rounded transition-colors"
            title="Edit"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 text-red-600 hover:bg-red-50 rounded transition-colors"
            title="Delete"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Generate Video Button */}
      {item.script && !item.isCompleted && (
        <div className="pt-2 border-t border-zinc-200">
          <button
            onClick={onGenerate}
            disabled={generating}
            className="w-full px-3 py-2 text-sm font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {generating ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Generate Video
              </>
            )}
          </button>
        </div>
      )}
    </div>
  )
}
