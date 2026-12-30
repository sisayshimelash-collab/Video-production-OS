import { Clapperboard } from 'lucide-react'

const OPTIONS = [
  { id: null, label: 'Auto', hint: 'Picks the editing style that fits your script' },
  { id: 'documentary', label: 'Punchy', hint: 'Fast YouTube documentary: quick cuts, punch-ins, a hook burst' },
  { id: 'kinetic', label: 'Kinetic', hint: 'Shorts energy: very fast cuts, flashes, lots of motion' },
  { id: 'cinematic', label: 'Cinematic', hint: 'Slower, soft transitions, film grain' },
  { id: 'explainer', label: 'Explainer', hint: 'Animated cards act out your points (search bars, people grids, checklists, steps) over a dimmed background' },
  { id: 'calm', label: 'Calm', hint: 'Relaxed: long shots, gentle fades' },
]

/** EditStyleSelector - how the video is cut, moved and dressed (transitions, effects, rhythm). */
export function EditStyleSelector({ value, onChange, disabled }) {
  const current = value || null
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900"><Clapperboard size={14} /> Editing style</span>
        <span className="text-[11px] text-zinc-500">{OPTIONS.find((o) => o.id === current)?.hint}</span>
      </div>
      <div role="radiogroup" aria-label="Editing style" className="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {OPTIONS.map((o) => (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={current === o.id}
            disabled={disabled}
            onClick={() => onChange(o.id)}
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
