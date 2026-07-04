import { useState, useEffect } from 'react'
import { fetchContentStats, fetchNiches } from '../../lib/api'
import { ContentList } from './ContentList'

/**
 * ContentLibrary - Main content library page with niche selection
 */
export function ContentLibrary() {
  const [stats, setStats] = useState([])
  const [niches, setNiches] = useState([])
  const [selectedNicheId, setSelectedNicheId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    try {
      setLoading(true)
      setError(null)
      
      const [statsData, nichesData] = await Promise.all([
        fetchContentStats(),
        fetchNiches()
      ])
      
      setStats(statsData.stats || [])
      setNiches(nichesData.niches || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-sm text-zinc-500">Loading content library...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
        <p className="text-sm text-red-600">{error}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-zinc-800 mb-2">
          Content Library
        </h1>
        <p className="text-sm text-zinc-600">
          Store video ideas, scripts, and generate videos per niche
        </p>
      </div>

      {/* Niche Stats Grid */}
      {!selectedNicheId && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {stats.map((stat) => (
            <button
              key={stat.nicheId}
              onClick={() => setSelectedNicheId(stat.nicheId)}
              className="bg-white border border-zinc-200 rounded-lg p-5 hover:shadow-md hover:border-zinc-300 transition-all text-left"
            >
              {/* Niche Header */}
              <div className="flex items-center gap-3 mb-3">
                <div className="text-3xl">{stat.nicheIcon}</div>
                <div className="flex-1">
                  <h3 className="text-base font-semibold text-zinc-800">
                    {stat.nicheName}
                  </h3>
                </div>
                <svg className="w-5 h-5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-zinc-50 rounded p-2">
                  <div className="text-lg font-bold text-zinc-800">{stat.totalIdeas}</div>
                  <div className="text-xs text-zinc-500">Total</div>
                </div>
                <div className="bg-yellow-50 rounded p-2">
                  <div className="text-lg font-bold text-yellow-700">{stat.pendingIdeas}</div>
                  <div className="text-xs text-yellow-600">Pending</div>
                </div>
                <div className="bg-green-50 rounded p-2">
                  <div className="text-lg font-bold text-green-700">{stat.completedIdeas}</div>
                  <div className="text-xs text-green-600">Done</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!selectedNicheId && stats.length === 0 && (
        <div className="text-center py-12 bg-zinc-50 rounded-lg border border-zinc-200">
          <div className="text-4xl mb-3">📚</div>
          <p className="text-sm text-zinc-600 mb-4">No niches available</p>
          <p className="text-xs text-zinc-500">
            Create niches in the Niches tab first
          </p>
        </div>
      )}

      {/* Content List for Selected Niche */}
      {selectedNicheId && (
        <ContentList 
          nicheId={selectedNicheId}
          niche={niches.find(n => n.id === selectedNicheId)}
          onBack={() => setSelectedNicheId(null)}
          onUpdate={loadData}
        />
      )}
    </div>
  )
}
