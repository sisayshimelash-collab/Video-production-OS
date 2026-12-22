import { Gauge } from 'lucide-react'

const OPTIONS = [
  { id: null, label: 'Auto', hint: 'Matches the topic' },
  { id: 'calm', label: 'Calm', hint: 'A new picture every ~4.5s' },
  { id: 'normal', label: 'Normal', hint: 'Every ~3s' },
  { id: 'fast', label: 'Fast', hint: 'Every ~2s — punchy' },
]

/**
 * PaceSelector — how quickly the picture changes. Long scenes are cut into short shots,
 * each with its own visual, so nothing sits on screen for long.
 */
export function PaceSelector({ value, onChange, disabled }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900"><Gauge size={14} /> Editing pace</span>
        <span className="text-[11px] text-zinc-500">{OPTIONS.find((o) => o.id === value)?.hint}</span>
      </div>
      <div role="radiogroup" aria-label="Editing pace" className="mt-2 grid grid-cols-4 gap-1.5">
        {OPTIONS.map((o) => (
          <button
            key={String(o.id)}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            disabled={disabled}
            onClick={() => onChange(o.id)}
            className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
              value === o.id ? 'border-violet-400 bg-violet-500/25 text-white' : 'border-zinc-200 text-zinc-600 hover:border-zinc-300 hover:text-zinc-900'
            } disabled:opacity-50`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
