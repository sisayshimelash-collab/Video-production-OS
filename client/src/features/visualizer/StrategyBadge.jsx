/**
 * StrategyBadge
 * Colour-coded pill for each visual primitive type.
 * Maps directly to the visualContract.visualPrimitive values from the server.
 */

const BADGE_STYLES = {
  stat_card:        'bg-amber-50 text-amber-700 border-amber-200',
  comparison_chart: 'bg-blue-50 text-blue-700 border-blue-200',
  quote_card:       'bg-violet-50 text-violet-700 border-violet-200',
  timeline_card:    'bg-emerald-50 text-emerald-700 border-emerald-200',
  image_pan:        'bg-sky-50 text-sky-700 border-sky-200',
  stock:            'bg-zinc-50 text-zinc-500 border-zinc-200',
}

const BADGE_LABELS = {
  stat_card:        'Stat Card',
  comparison_chart: 'Chart',
  quote_card:       'Quote',
  timeline_card:    'Timeline',
  image_pan:        'Ken Burns',
  stock:            'Stock',
}

const BADGE_ICONS = {
  stat_card:        '📊',
  comparison_chart: '📈',
  quote_card:       '💬',
  timeline_card:    '📅',
  image_pan:        '🎞️',
  stock:            '🎬',
}

export function StrategyBadge({ primitive, showIcon = true, size = 'sm' }) {
  const style = BADGE_STYLES[primitive] || BADGE_STYLES.stock
  const label = BADGE_LABELS[primitive] || primitive
  const icon  = BADGE_ICONS[primitive]  || '🎬'

  const sizeClass = size === 'xs'
    ? 'text-[10px] px-1.5 py-0.5'
    : 'text-xs px-2 py-0.5'

  return (
    <span className={`
      inline-flex items-center gap-1 rounded-full border font-medium
      ${sizeClass} ${style}
    `}>
      {showIcon && <span className="text-[10px]">{icon}</span>}
      {label}
    </span>
  )
}
