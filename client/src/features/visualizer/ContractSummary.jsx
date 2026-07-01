import { StrategyBadge } from './StrategyBadge'

/**
 * ContractSummary
 *
 * Shows the breakdown of visual primitive types across all scenes.
 * Gives an at-a-glance view of how the engine has decided to visualise the script.
 *
 * Example output:
 *   Stock     ████████████████ 48
 *   Stat Card ████ 8
 *   Quote     ██ 4
 *   Timeline  ███ 6
 */

const PRIMITIVE_ORDER = ['stat_card', 'comparison_chart', 'quote_card', 'timeline_card', 'image_pan', 'stock']

const BAR_COLOURS = {
  stat_card:        '#f59e0b',
  comparison_chart: '#3b82f6',
  quote_card:       '#8b5cf6',
  timeline_card:    '#10b981',
  image_pan:        '#0ea5e9',
  stock:            '#a1a1aa',
}

export function ContractSummary({ scenes }) {
  if (!scenes || scenes.length === 0) return null

  // Count each primitive type
  const counts = {}
  let peakCount = 0

  for (const scene of scenes) {
    const p = scene.visualContract?.visualPrimitive || 'stock'
    counts[p] = (counts[p] || 0) + 1
    if (scene.visualContract?.emotionalPeak) peakCount++
  }

  const total    = scenes.length
  const nonStock = total - (counts.stock || 0)

  // Sort by PRIMITIVE_ORDER, then any unknown at end
  const entries = PRIMITIVE_ORDER
    .filter((p) => counts[p] > 0)
    .map((p) => ({ primitive: p, count: counts[p] }))

  const maxCount = Math.max(...entries.map((e) => e.count), 1)

  return (
    <div className="bg-white border border-zinc-100 rounded-xl p-4 space-y-3">

      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-zinc-700">Visual Strategy Distribution</p>
        <div className="flex items-center gap-3">
          {nonStock > 0 && (
            <span className="text-[10px] text-emerald-600 font-medium">
              {nonStock} graphic{nonStock !== 1 ? 's' : ''} generated
            </span>
          )}
          {peakCount > 0 && (
            <span className="text-[10px] text-red-500 font-medium">
              {peakCount} emotional peak{peakCount !== 1 ? 's' : ''}
            </span>
          )}
          <span className="text-[10px] text-zinc-400">
            {total} scenes total
          </span>
        </div>
      </div>

      {/* Bar chart */}
      <div className="space-y-2">
        {entries.map(({ primitive, count }) => {
          const pct = (count / maxCount) * 100
          return (
            <div key={primitive} className="flex items-center gap-2">
              <div className="w-24 shrink-0">
                <StrategyBadge primitive={primitive} size="xs" showIcon={false} />
              </div>
              <div className="flex-1 h-2 rounded-full bg-zinc-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: BAR_COLOURS[primitive] || '#a1a1aa',
                  }}
                />
              </div>
              <span className="text-[10px] font-mono text-zinc-500 w-6 text-right shrink-0">
                {count}
              </span>
            </div>
          )
        })}
      </div>

      {/* Insight line */}
      {nonStock > 0 && (
        <p className="text-[10px] text-zinc-400 border-t border-zinc-50 pt-2">
          {Math.round((nonStock / total) * 100)}% of scenes will use generated graphics
          instead of stock footage
        </p>
      )}
    </div>
  )
}
