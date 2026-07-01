/**
 * ProgressBar — animated horizontal progress indicator.
 * Accepts 0–100 percent value.
 */
export function ProgressBar({ percent = 0, className = '' }) {
  return (
    <div className={`w-full bg-zinc-100 rounded-full h-1.5 overflow-hidden ${className}`}>
      <div
        className="h-full bg-zinc-800 rounded-full transition-all duration-500 ease-out"
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </div>
  )
}
