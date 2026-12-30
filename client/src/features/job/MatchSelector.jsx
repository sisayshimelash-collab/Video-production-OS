import { ScanSearch } from 'lucide-react'

const OPTIONS = [
  { id: 'lenient', label: 'Lenient', hint: 'Keeps more of what was found' },
  { id: 'balanced', label: 'Balanced', hint: 'Re-picks pictures that clearly do not fit (recommended)' },
  { id: 'strict', label: 'Strict', hint: 'Re-picks anything that is not a strong match' },
]

/**
 * MatchSelector — how picky the automatic picture check is.
 * Every shot is scored against the words spoken over it before rendering; weak ones are re-picked.
 */
export function MatchSelector({ value, onChange, disabled }) {
  const current = value || 'balanced'
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900"><ScanSearch size={14} /> Picture match check</span>
        <span className="text-[11px] text-zinc-500">{OPTIONS.find((o) => o.id === current)?.hint}</span>
      </div>
      <div role="radiogroup" aria-label="Picture match check" className="mt-2 grid grid-cols-3 gap-1.5">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={current === o.id}
            disabled={disabled}
            onClick={() => onChange(o.id === 'balanced' ? null : o.id)}
            className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
              current === o.id ? 'border-violet-400 bg-violet-500/25 text-white' : 'border-zinc-200 text-zinc-600 hover:border-zinc-300 hover:text-zinc-900'
            } disabled:opacity-50`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
