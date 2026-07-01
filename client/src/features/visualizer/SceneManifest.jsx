import { useState, useMemo } from 'react'
import { SceneContractCard } from './SceneContractCard'
import { ContractSummary } from './ContractSummary'
import { StrategyBadge } from './StrategyBadge'

/**
 * SceneManifest
 *
 * Full scene list with:
 *   - ContractSummary distribution chart at top
 *   - Filter tabs (All / Graphics / Stock / Peaks)
 *   - Expandable SceneContractCard per scene
 *   - Search filter by scene text
 */

const FILTER_TABS = [
  { key: 'all',      label: 'All' },
  { key: 'graphics', label: 'Graphics' },
  { key: 'stock',    label: 'Stock' },
  { key: 'peaks',    label: '⚡ Peaks' },
]

const GRAPHIC_PRIMITIVES = ['stat_card', 'comparison_chart', 'quote_card', 'timeline_card']

export function SceneManifest({ scenes, isActive }) {
  const [tab,    setTab]    = useState('all')
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    if (!scenes) return []

    let result = scenes

    // Tab filter
    if (tab === 'graphics') {
      result = result.filter((s) =>
        GRAPHIC_PRIMITIVES.includes(s.visualContract?.visualPrimitive)
      )
    } else if (tab === 'stock') {
      result = result.filter((s) =>
        !GRAPHIC_PRIMITIVES.includes(s.visualContract?.visualPrimitive)
      )
    } else if (tab === 'peaks') {
      result = result.filter((s) => s.visualContract?.emotionalPeak === true)
    }

    // Text search
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(
        (s) =>
          s.text?.toLowerCase().includes(q) ||
          s.visualContract?.assetFallback?.searchKeywords?.toLowerCase().includes(q)
      )
    }

    return result
  }, [scenes, tab, search])

  if (!scenes || scenes.length === 0) return null

  const hasContracts = scenes.some((s) => s.visualContract)

  return (
    <div className="space-y-4">

      {/* Summary chart — only shown after Gemini has run */}
      {hasContracts && (
        <ContractSummary scenes={scenes} />
      )}

      {/* Section header + controls */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
            {isActive ? 'Scenes — processing…' : `Scenes (${scenes.length})`}
          </p>
        </div>

        {/* Filter tabs */}
        {hasContracts && (
          <div className="flex gap-1">
            {FILTER_TABS.map((t) => {
              // Compute count per tab
              let count = 0
              if (t.key === 'all')      count = scenes.length
              else if (t.key === 'graphics') count = scenes.filter((s) => GRAPHIC_PRIMITIVES.includes(s.visualContract?.visualPrimitive)).length
              else if (t.key === 'stock')    count = scenes.filter((s) => !GRAPHIC_PRIMITIVES.includes(s.visualContract?.visualPrimitive)).length
              else if (t.key === 'peaks')    count = scenes.filter((s) => s.visualContract?.emotionalPeak).length

              if (count === 0 && t.key !== 'all') return null

              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`
                    text-[10px] font-medium px-2.5 py-1 rounded-full transition-colors
                    ${tab === t.key
                      ? 'bg-zinc-900 text-white'
                      : 'bg-zinc-100 text-zinc-500 hover:bg-zinc-200'
                    }
                  `}
                >
                  {t.label} <span className="opacity-60">{count}</span>
                </button>
              )
            })}
          </div>
        )}

        {/* Search */}
        {scenes.length > 8 && (
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search scenes…"
            className="
              w-full text-xs px-3 py-1.5 rounded-lg border border-zinc-200
              bg-white text-zinc-700 placeholder:text-zinc-300
              focus:outline-none focus:ring-1 focus:ring-zinc-300
            "
          />
        )}
      </div>

      {/* Scene list */}
      <div className="space-y-1.5">
        {filtered.length === 0 ? (
          <p className="text-xs text-zinc-400 text-center py-4">
            No scenes match this filter
          </p>
        ) : (
          filtered.map((scene) => (
            <SceneContractCard key={scene.index} scene={scene} />
          ))
        )}
      </div>

      {filtered.length < scenes.length && (
        <p className="text-[10px] text-zinc-400 text-center">
          Showing {filtered.length} of {scenes.length} scenes
        </p>
      )}

    </div>
  )
}
