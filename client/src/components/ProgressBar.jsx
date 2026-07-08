/**
 * ProgressBar — premium animated horizontal progress indicator with gradient and glow effects.
 * Accepts 0–100 percent value.
 */
export function ProgressBar({ percent = 0, className = '' }) {
  const normalizedPercent = Math.min(100, Math.max(0, percent));
  
  return (
    <div className={`relative w-full bg-slate-100 rounded-full h-2 overflow-hidden shadow-inner ${className}`}>
      {/* Background shimmer */}
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent animate-pulse" style={{ animationDuration: '2s' }} />
      
      {/* Progress bar */}
      <div
        className="relative h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 rounded-full transition-all duration-700 ease-out shadow-lg"
        style={{ 
          width: `${normalizedPercent}%`,
          boxShadow: normalizedPercent > 0 ? '0 0 20px rgba(99, 102, 241, 0.5)' : 'none'
        }}
      >
        {/* Inner highlight */}
        <div className="absolute inset-0 bg-gradient-to-b from-white/30 to-transparent rounded-full" />
        
        {/* Animated shine effect */}
        {normalizedPercent > 0 && normalizedPercent < 100 && (
          <div className="absolute right-0 top-0 bottom-0 w-16 bg-gradient-to-r from-transparent to-white/40 blur-sm" />
        )}
      </div>
      
      {/* Completion sparkle */}
      {normalizedPercent === 100 && (
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white to-transparent animate-pulse" style={{ animationDuration: '1s' }} />
      )}
    </div>
  );
}
