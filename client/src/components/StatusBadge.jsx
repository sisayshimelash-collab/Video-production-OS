/**
 * StatusBadge — displays a job status with appropriate color coding.
 */
const STATUS_STYLES = {
  CREATED:          'bg-zinc-100 text-zinc-600',
  PARSING:          'bg-blue-50 text-blue-700',
  FETCHING_ASSETS:  'bg-violet-50 text-violet-700',
  GENERATING_VOICE: 'bg-amber-50 text-amber-700',
  RENDERING:        'bg-orange-50 text-orange-700',
  COMPLETE:         'bg-emerald-50 text-emerald-700',
  FAILED:           'bg-red-50 text-red-700',
  CANCELLED:        'bg-zinc-100 text-zinc-500',
}

const STATUS_LABELS = {
  CREATED:          'Created',
  PARSING:          'Parsing',
  FETCHING_ASSETS:  'Fetching Assets',
  GENERATING_VOICE: 'Generating Voice',
  RENDERING:        'Rendering',
  COMPLETE:         'Complete',
  FAILED:           'Failed',
  CANCELLED:        'Cancelled',
}

export function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || 'bg-zinc-100 text-zinc-500'
  const label = STATUS_LABELS[status] || status

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${style}`}>
      {label}
    </span>
  )
}
