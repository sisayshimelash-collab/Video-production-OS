import { useState } from 'react'
import { deleteAllVideos } from '../../lib/api'
import { VoiceManagement } from '../voices/VoiceManagement'
import MusicLibrary from '../music/MusicLibrary'

/**
 * Settings - System settings and maintenance
 */
export function Settings() {
  const [clearing, setClearing] = useState(false)
  const [clearResult, setClearResult] = useState(null)
  const [error, setError] = useState(null)
  const [showConfirm, setShowConfirm] = useState(false)
  const [activeTab, setActiveTab] = useState('voices') // voices, music, storage, system

  async function handleClearAll() {
    if (!showConfirm) {
      setShowConfirm(true)
      return
    }

    try {
      setClearing(true)
      setError(null)
      setClearResult(null)

      const result = await deleteAllVideos()
      
      setClearResult(result)
      setShowConfirm(false)
      
    } catch (err) {
      setError(err.message)
    } finally {
      setClearing(false)
    }
  }

  function handleCancel() {
    setShowConfirm(false)
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-zinc-800 mb-2">
          Settings & Maintenance
        </h1>
        <p className="text-sm text-zinc-600">
          Manage system settings and perform maintenance tasks
        </p>
      </div>

      {/* Tabs */}
      <div className="bg-white border border-zinc-200 rounded-lg">
        <div className="flex border-b border-zinc-200">
          <button
            onClick={() => setActiveTab('voices')}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === 'voices'
                ? 'text-purple-600 border-b-2 border-purple-600'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            🎤 Voices
          </button>
          <button
            onClick={() => setActiveTab('music')}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === 'music'
                ? 'text-purple-600 border-b-2 border-purple-600'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            🎵 Music Library
          </button>
          <button
            onClick={() => setActiveTab('storage')}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === 'storage'
                ? 'text-purple-600 border-b-2 border-purple-600'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            💾 Storage
          </button>
          <button
            onClick={() => setActiveTab('system')}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === 'system'
                ? 'text-purple-600 border-b-2 border-purple-600'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            ⚙️ System
          </button>
        </div>

        <div className="p-6">
          {/* Voice Management Tab */}
          {activeTab === 'voices' && <VoiceManagement />}

          {/* Music Library Tab */}
          {activeTab === 'music' && <MusicLibrary />}

          {/* Storage Management Tab */}
          {activeTab === 'storage' && (
            <div className="space-y-6">{/* Storage Management Section */}
        <div>
          <h2 className="text-lg font-semibold text-zinc-800 mb-1">
            Storage Management
          </h2>
          <p className="text-sm text-zinc-600">
            Free up disk space by clearing generated videos and assets
          </p>
        </div>

        {/* Success Message */}
        {clearResult && (
          <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
            <div className="flex items-start gap-3">
              <svg className="w-5 h-5 text-green-600 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-green-800 mb-1">
                  Storage Cleared Successfully
                </h3>
                <div className="text-sm text-green-700 space-y-1">
                  <p>✅ Deleted {clearResult.deletedCount} videos</p>
                  <p>✅ Freed {clearResult.freedGB} GB ({clearResult.freedMB} MB)</p>
                  {clearResult.errors && clearResult.errors.length > 0 && (
                    <p className="text-orange-600">⚠️ {clearResult.errors.length} errors occurred</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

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

        {/* Clear All Section */}
        <div className="border border-red-200 rounded-lg p-4 bg-red-50">
          <div className="flex items-start gap-4">
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-red-900 mb-1">
                ⚠️ Clear All Videos & Assets
              </h3>
              <p className="text-xs text-red-700 mb-3">
                This will permanently delete:
              </p>
              <ul className="text-xs text-red-700 space-y-1 ml-4 mb-3">
                <li>• All generated video files</li>
                <li>• All downloaded assets (images, videos, audio)</li>
                <li>• All job data and metadata</li>
              </ul>
              <p className="text-xs font-semibold text-red-800">
                ⚠️ This action cannot be undone!
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {!showConfirm ? (
                <button
                  onClick={handleClearAll}
                  disabled={clearing}
                  className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Clear All
                </button>
              ) : (
                <>
                  <button
                    onClick={handleClearAll}
                    disabled={clearing}
                    className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors animate-pulse"
                  >
                    {clearing ? 'Deleting...' : '⚠️ Confirm Delete'}
                  </button>
                  <button
                    onClick={handleCancel}
                    disabled={clearing}
                    className="px-4 py-2 text-sm font-medium text-zinc-600 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 disabled:opacity-50 transition-colors"
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Info Box */}
        <div className="flex items-start gap-3 p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <svg className="w-5 h-5 text-blue-600 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div className="flex-1 text-sm text-blue-700">
            <p className="font-medium mb-1">💡 Tip:</p>
            <p>
              This clears all generated content but keeps your niches, prompts, and configurations.
              You can create new videos anytime.
            </p>
          </div>
        </div>
          </div>
          )}

          {/* System Information Tab */}
          {activeTab === 'system' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-zinc-800 mb-1">
                  System Information
                </h2>
                <p className="text-sm text-zinc-600">
                  Technical details about your installation
                </p>
              </div>
              <div className="space-y-2 text-sm text-zinc-600">
                <div className="flex justify-between">
                  <span>Backend Server:</span>
                  <span className="font-mono text-zinc-800">http://localhost:3001</span>
                </div>
                <div className="flex justify-between">
                  <span>Frontend:</span>
                  <span className="font-mono text-zinc-800">http://localhost:5174</span>
                </div>
                <div className="flex justify-between">
                  <span>Node.js Version:</span>
                  <span className="font-mono text-zinc-800">{typeof process !== 'undefined' ? process.version : 'N/A'}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

