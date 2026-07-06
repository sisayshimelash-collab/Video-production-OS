import { useState, useMemo } from 'react'
import api from '../../lib/api'

/**
 * KeywordReviewModal — allows user to review and edit Gemini-generated keywords
 * as JSON before the asset fetching stage begins.
 *
 * Workflow:
 * 1. Shows JSON with scene text + keywords
 * 2. User copies JSON, edits externally (or in-place)
 * 3. User pastes updated JSON back
 * 4. System validates and applies changes
 *
 * @param {Object} job - Full job object from the API
 * @param {Function} onApprove - Callback when keywords are approved
 * @param {Function} onError - Callback when approval fails
 */
export function KeywordReviewModal({ job, onApprove, onError }) {
  // Build initial JSON structure from job scenes
  const initialJson = useMemo(() => {
    return JSON.stringify(
      job.scenes.map((scene) => ({
        scene: scene.index + 1,
        text: scene.text,
        entityReference: scene.visualContract?.entityReference ?? false,
        entityName: scene.visualContract?.entityName ?? null,
        primaryKeywords: scene.visualContract?.assetFallback?.searchKeywords || scene.searchKeywords || '',
        fallbackKeywords: scene.visualContract?.assetFallback?.searchKeywordsFallback || scene.searchKeywordsFallback || '',
      })),
      null,
      2
    )
  }, [job.scenes])

  const [jsonText, setJsonText] = useState(initialJson)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [parseError, setParseError] = useState(null)
  const [hasCopied, setHasCopied] = useState(false)

  // Copy JSON to clipboard
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText)
      setHasCopied(true)
      setTimeout(() => setHasCopied(false), 2000)
    } catch (err) {
      onError('Failed to copy to clipboard')
    }
  }

  // Reset to original JSON
  const handleReset = () => {
    setJsonText(initialJson)
    setParseError(null)
  }

  // Validate and approve keywords
  const handleApprove = async () => {
    setIsSubmitting(true)
    setParseError(null)

    try {
      // Parse JSON
      let parsedScenes
      try {
        parsedScenes = JSON.parse(jsonText)
      } catch (err) {
        setParseError(`Invalid JSON: ${err.message}`)
        setIsSubmitting(false)
        return
      }

      // Validate structure
      if (!Array.isArray(parsedScenes)) {
        setParseError('JSON must be an array of scenes')
        setIsSubmitting(false)
        return
      }

      if (parsedScenes.length !== job.scenes.length) {
        setParseError(
          `Expected ${job.scenes.length} scenes, but got ${parsedScenes.length}`
        )
        setIsSubmitting(false)
        return
      }

      // Build scene edits from JSON
      const sceneEdits = []
      for (let i = 0; i < parsedScenes.length; i++) {
        const parsed = parsedScenes[i]
        const original = job.scenes[i]

        // Validate required fields
        if (typeof parsed.scene !== 'number') {
          setParseError(`Scene ${i + 1}: missing or invalid "scene" field`)
          setIsSubmitting(false)
          return
        }

        if (typeof parsed.primaryKeywords !== 'string') {
          setParseError(`Scene ${i + 1}: missing or invalid "primaryKeywords" field`)
          setIsSubmitting(false)
          return
        }

        // Check if anything changed - compare against visualContract keywords
        const originalPrimary = original.visualContract?.assetFallback?.searchKeywords || original.searchKeywords || ''
        const originalFallback = original.visualContract?.assetFallback?.searchKeywordsFallback || original.searchKeywordsFallback || ''
        
        const primaryChanged = parsed.primaryKeywords !== originalPrimary
        const fallbackChanged = (parsed.fallbackKeywords || '') !== originalFallback

        if (primaryChanged || fallbackChanged) {
          sceneEdits.push({
            index: i,
            searchKeywords: parsed.primaryKeywords,
            searchKeywordsFallback: parsed.fallbackKeywords || '',
          })
        }
      }

      // Send approval to backend
      await api.patch(`/jobs/${job.id}/keywords`, {
        scenes: sceneEdits.length > 0 ? sceneEdits : undefined,
        approved: true,
      })

      onApprove()
    } catch (err) {
      onError(err.message || 'Failed to approve keywords')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900">Review Keywords (JSON)</h2>
          <p className="text-sm text-slate-500 mt-1">
            Copy the JSON below, edit externally if needed, paste back, and approve. Each scene has a <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">text</code>, <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">primaryKeywords</code>, and <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">fallbackKeywords</code>.
          </p>
        </div>

        {/* JSON editor (scrollable) */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="relative">
            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value)
                setParseError(null)
              }}
              className="w-full h-96 px-4 py-3 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-slate-50"
              spellCheck={false}
              placeholder="Paste updated JSON here..."
            />
            
            {/* Copy button (top-right of textarea) */}
            <button
              onClick={handleCopy}
              className="absolute top-2 right-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors shadow-sm"
            >
              {hasCopied ? '✓ Copied' : 'Copy JSON'}
            </button>
          </div>

          {/* Parse error */}
          {parseError && (
            <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-md">
              <p className="text-xs font-medium text-red-800 mb-1">JSON Error</p>
              <p className="text-xs text-red-700 font-mono">{parseError}</p>
            </div>
          )}

          {/* Instructions */}
          <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-md space-y-2">
            <p className="text-xs font-medium text-blue-900">How to use:</p>
            <ol className="text-xs text-blue-800 space-y-1 list-decimal list-inside">
              <li>Click "Copy JSON" to copy the entire JSON structure</li>
              <li>Paste into ChatGPT, Claude, or any text editor to refine keywords</li>
              <li>Copy the updated JSON back and paste it here</li>
              <li>Click "Approve & Continue" to proceed with asset fetching</li>
            </ol>
            <p className="text-xs text-blue-700 mt-3">
              <strong>Note:</strong> Do not change the <code className="bg-blue-100 px-1 py-0.5 rounded">scene</code> numbers or <code className="bg-blue-100 px-1 py-0.5 rounded">text</code> fields. Only edit keywords.
            </p>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <p className="text-xs text-slate-500">
              {job.scenes.length} scene{job.scenes.length !== 1 ? 's' : ''}
            </p>
            <button
              onClick={handleReset}
              className="text-xs text-blue-600 hover:text-blue-700 transition-colors underline"
            >
              Reset to original
            </button>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleApprove}
              disabled={isSubmitting}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isSubmitting ? 'Validating...' : 'Approve & Continue'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
