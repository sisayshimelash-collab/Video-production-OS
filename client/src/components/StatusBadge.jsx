/**
 * StatusBadge — premium status indicator with icons and gradient backgrounds.
 */
const STATUS_CONFIG = {
  CREATED: {
    style: 'bg-gradient-to-r from-slate-100 to-slate-50 text-slate-700 border border-slate-200',
    icon: '◯',
    label: 'Created',
  },
  PARSING: {
    style: 'bg-gradient-to-r from-blue-100 to-cyan-50 text-blue-700 border border-blue-200 shadow-sm shadow-blue-500/20',
    icon: '⚡',
    label: 'Parsing',
    pulse: true,
  },
  KEYWORD_REVIEW: {
    style: 'bg-gradient-to-r from-amber-100 to-yellow-50 text-amber-700 border border-amber-200 shadow-sm shadow-amber-500/20',
    icon: '👁️',
    label: 'Keyword Review',
    pulse: true,
  },
  FETCHING_ASSETS: {
    style: 'bg-gradient-to-r from-violet-100 to-purple-50 text-violet-700 border border-violet-200 shadow-sm shadow-violet-500/20',
    icon: '🎨',
    label: 'Fetching Assets',
    pulse: true,
  },
  GENERATING_VOICE: {
    style: 'bg-gradient-to-r from-amber-100 to-orange-50 text-amber-700 border border-amber-200 shadow-sm shadow-amber-500/20',
    icon: '🎙️',
    label: 'Generating Voice',
    pulse: true,
  },
  RENDERING: {
    style: 'bg-gradient-to-r from-orange-100 to-rose-50 text-orange-700 border border-orange-200 shadow-sm shadow-orange-500/20',
    icon: '🎬',
    label: 'Rendering',
    pulse: true,
  },
  COMPLETE: {
    style: 'bg-gradient-to-r from-emerald-100 to-teal-50 text-emerald-700 border border-emerald-200 shadow-sm shadow-emerald-500/20',
    icon: '✓',
    label: 'Complete',
  },
  FAILED: {
    style: 'bg-gradient-to-r from-red-100 to-rose-50 text-red-700 border border-red-200 shadow-sm shadow-red-500/20',
    icon: '✕',
    label: 'Failed',
  },
  CANCELLED: {
    style: 'bg-gradient-to-r from-slate-100 to-gray-50 text-slate-500 border border-slate-200',
    icon: '○',
    label: 'Cancelled',
  },
};

export function StatusBadge({ status }) {
  const config = STATUS_CONFIG[status] || {
    style: 'bg-slate-100 text-slate-500 border border-slate-200',
    icon: '•',
    label: status,
  };

  return (
    <span className={`
      inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold
      transition-all duration-200 backdrop-blur-sm
      ${config.style}
      ${config.pulse ? 'animate-pulse' : ''}
    `}>
      <span className="text-sm">{config.icon}</span>
      <span>{config.label}</span>
    </span>
  );
}
