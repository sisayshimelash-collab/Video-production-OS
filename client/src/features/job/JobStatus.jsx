import { StatusBadge } from '../../components/StatusBadge'
import { ProgressBar } from '../../components/ProgressBar'
import { ResourceUsageVisualization } from './ResourceUsageVisualization'

const STAGES = [
  { key: 'PARSING',          label: 'Parse script' },
  { key: 'FETCHING_ASSETS',  label: 'Fetch visuals' },
  { key: 'GENERATING_VOICE', label: 'Generate narration' },
  { key: 'RENDERING',        label: 'Render video' },
  { key: 'COMPLETE',         label: 'Complete' },
]

const STAGE_ORDER = STAGES.map((s) => s.key)

function getStageState(stageKey, currentStatus) {
  if (currentStatus === 'FAILED' || currentStatus === 'CANCELLED') return 'inactive'
  const currentIndex = STAGE_ORDER.indexOf(currentStatus)
  const stageIndex = STAGE_ORDER.indexOf(stageKey)
  if (stageIndex < currentIndex) return 'done'
  if (stageIndex === currentIndex) return 'active'
  return 'pending'
}

/**
 * JobStatus — displays the current pipeline stage, progress bar, and scene metadata.
 *
 * @param {Object} job   - Full job object from the API
 * @param {string} error - Error message (when job.status === 'FAILED')
 */
export function JobStatus({ job, error }) {
  if (!job) return null

  const isActive = !['COMPLETE', 'FAILED', 'CANCELLED'].includes(job.status)

  return (
    <div className="space-y-4">

      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm font-mono text-zinc-400">{job.id.slice(0, 8)}…</span>
          <StatusBadge status={job.status} />
          {/* Video mode badge */}
          {job.videoMode && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-100">
              {job.videoMode}
            </span>
          )}
        </div>
        {job.scenes.length > 0 && (
          <span className="text-xs text-zinc-400">
            {job.scenes.length} scene{job.scenes.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Stage timeline */}
      <div className="flex items-center gap-1">
        {STAGES.map((stage, i) => {
          const state = getStageState(stage.key, job.status)
          return (
            <div key={stage.key} className="flex items-center gap-1 flex-1">
              <div className="flex flex-col items-center flex-1">
                <div className={`
                  w-2 h-2 rounded-full mb-1 transition-colors duration-300
                  ${state === 'done'    ? 'bg-emerald-500' : ''}
                  ${state === 'active'  ? 'bg-zinc-800 animate-pulse' : ''}
                  ${state === 'pending' ? 'bg-zinc-200' : ''}
                  ${state === 'inactive' ? 'bg-zinc-200' : ''}
                `} />
                <span className={`
                  text-center leading-tight
                  ${window.innerWidth < 640 ? 'text-[9px]' : 'text-[10px]'}
                  ${state === 'done'    ? 'text-emerald-600' : ''}
                  ${state === 'active'  ? 'text-zinc-800 font-medium' : ''}
                  ${state === 'pending' || state === 'inactive' ? 'text-zinc-300' : ''}
                `}>
                  {stage.label}
                </span>
              </div>
              {i < STAGES.length - 1 && (
                <div className={`
                  h-px flex-1 mb-4 transition-colors duration-300
                  ${STAGE_ORDER.indexOf(job.status) > i ? 'bg-emerald-300' : 'bg-zinc-100'}
                `} />
              )}
            </div>
          )
        })}
      </div>

      {/* Progress bar (only during active processing) */}
      {isActive && (
        <div className="space-y-1.5">
          <ProgressBar percent={job.progress?.percent || 0} />
          {job.progress?.message && (
            <div className="flex items-center gap-2">
              <p className="text-xs text-zinc-400">{job.progress.message}</p>
              {/* Narrative analysis indicator */}
              {job.progress.message?.includes('narrative') && (
                <span className="text-xs text-purple-500">🧠</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Narrative Context Display (after analysis completes) */}
      {job.narrativeContext && job.status !== 'CREATED' && (
        <div className="p-3 bg-purple-50 border border-purple-100 rounded-lg space-y-2">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-semibold text-purple-700">🧠 Narrative Intelligence</span>
          </div>
          
          {/* Main Theme */}
          {job.narrativeContext.mainTheme && (
            <div className="space-y-0.5">
              <p className="text-[10px] font-medium text-purple-600 uppercase tracking-wide">Theme</p>
              <p className="text-xs text-purple-800">{job.narrativeContext.mainTheme}</p>
            </div>
          )}
          
          {/* Metadata row: Tone & Niche */}
          <div className="flex gap-4 flex-wrap">
            {job.narrativeContext.documentaryTone && (
              <div className="space-y-0.5">
                <p className="text-[10px] font-medium text-purple-600 uppercase tracking-wide">Tone</p>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                  {job.narrativeContext.documentaryTone.replace(/_/g, ' ')}
                </span>
              </div>
            )}
            
            {job.narrativeContext.niche && (
              <div className="space-y-0.5">
                <p className="text-[10px] font-medium text-purple-600 uppercase tracking-wide">Niche</p>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                  {job.narrativeContext.niche}
                </span>
              </div>
            )}
          </div>
          
          {/* Sub-themes */}
          {job.narrativeContext.subThemes && job.narrativeContext.subThemes.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-medium text-purple-600 uppercase tracking-wide">Sub-themes</p>
              <div className="flex gap-1.5 flex-wrap">
                {job.narrativeContext.subThemes.map((theme, i) => (
                  <span key={i} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-purple-100 text-purple-600">
                    {theme}
                  </span>
                ))}
              </div>
            </div>
          )}
          
          {/* Recurring Entities */}
          {job.narrativeContext.recurringEntities && job.narrativeContext.recurringEntities.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-medium text-purple-600 uppercase tracking-wide">Key Entities</p>
              <div className="flex gap-1.5 flex-wrap">
                {job.narrativeContext.recurringEntities.map((entity, i) => (
                  <span key={i} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-purple-50 text-purple-700 border border-purple-200">
                    {entity}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error state */}
      {job.status === 'FAILED' && error && (
        <div className="p-3 bg-red-50 border border-red-100 rounded-lg">
          <p className="text-xs font-medium text-red-700 mb-1">Generation failed</p>
          <p className="text-xs text-red-600 font-mono">{error}</p>
        </div>
      )}

      {/* Resource Usage Visualization (Task 3) */}
      {job.status === 'COMPLETE' && job.resourceUsageSummary && (
        <ResourceUsageVisualization job={job} />
      )}

    </div>
  )
}
