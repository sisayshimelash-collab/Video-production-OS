import { useState } from 'react'
import { NicheList } from './NicheList'
import { NicheForm } from './NicheForm'
import { PromptEditor } from './PromptEditor'

/**
 * NicheManagement - Main page for managing niches
 */
export function NicheManagement() {
  const [showForm, setShowForm] = useState(false)
  const [editingNiche, setEditingNiche] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [showPromptEditor, setShowPromptEditor] = useState(false)
  const [managingPromptNiche, setManagingPromptNiche] = useState(null)

  function handleCreateNew() {
    setEditingNiche(null)
    setShowForm(true)
  }

  function handleEdit(niche) {
    setEditingNiche(niche)
    setShowForm(true)
  }

  function handleManagePrompt(niche) {
    setManagingPromptNiche(niche)
    setShowPromptEditor(true)
  }

  function handleSave() {
    setShowForm(false)
    setEditingNiche(null)
    setRefreshKey(prev => prev + 1) // Trigger refresh
  }

  function handleCancel() {
    setShowForm(false)
    setEditingNiche(null)
  }

  function handleClosePromptEditor() {
    setShowPromptEditor(false)
    setManagingPromptNiche(null)
  }

  function handlePromptSaved() {
    setRefreshKey(prev => prev + 1) // Trigger refresh
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-zinc-800 mb-2">
          Niche & Prompt Management
        </h1>
        <p className="text-sm text-zinc-600">
          Manage your channels, prompts, and voice configurations. Each niche defines the AI behavior and voice for your videos.
        </p>
      </div>

      {/* Niche List */}
      <NicheList
        key={refreshKey}
        onCreateNew={handleCreateNew}
        onEdit={handleEdit}
        onManagePrompt={handleManagePrompt}
      />

      {/* Form Modal */}
      {showForm && (
        <NicheForm
          niche={editingNiche}
          onSave={handleSave}
          onCancel={handleCancel}
        />
      )}

      {/* Prompt Editor Modal */}
      {showPromptEditor && managingPromptNiche && (
        <PromptEditor
          niche={managingPromptNiche}
          onClose={handleClosePromptEditor}
          onSaved={handlePromptSaved}
        />
      )}
    </div>
  )
}
