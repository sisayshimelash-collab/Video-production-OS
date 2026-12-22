import { useEffect, useState } from 'react'
import { Replace, Loader2, AlertCircle, CheckCircle2, Scissors } from 'lucide-react'
import { SceneThumb } from './SceneThumb'
import { SwapDrawer } from './SwapDrawer'
import { sourceLabel } from './sourceLabel'

/** One clickable picture (a whole scene, or one shot of it). */
function Tile({ job, scene, shot = null, busy, disabled, onOpen, badge, caption }) {
  const asset = shot != null ? scene.shots?.[shot]?.assets?.[0] : scene.assets?.[0]
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onOpen}
      aria-label={shot != null ? `Change visual for scene ${scene.index + 1}, shot ${shot + 1}` : `Change visual for scene ${scene.index + 1}`}
      className="group relative text-left disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div className="relative">
        <SceneThumb jobId={job.id} scene={scene} shot={shot} revision={job.videoRevision || 0} />
        {badge && <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur">{badge}</span>}
        {caption && <span className="absolute right-1.5 bottom-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] text-white/90 backdrop-blur">{caption}</span>}
        {busy ? (
          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/55 backdrop-blur-sm"><Loader2 className="vp-spin text-white" size={20} /></span>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/0 text-white opacity-0 transition group-hover:bg-black/45 group-hover:opacity-100 group-focus-visible:opacity-100">
            <span className="vp-btn vp-btn-primary vp-btn-sm"><Replace size={14} /> Change</span>
          </span>
        )}
      </div>
      {shot == null && <span className={`vp-chip mt-1.5 ${asset?.source === 'user_swap' ? 'vp-chip-accent' : ''}`}>{sourceLabel(asset)}</span>}
    </button>
  )
}

/**
 * SceneEditor — every scene of a finished video with its visuals; click one to swap it.
 * Long scenes are cut into short shots (a new picture every few seconds) and each shot is its own tile.
 * The server re-renders only the touched scene (the rest are reused), so a swap takes seconds.
 */
export function SceneEditor({ job, onRefresh }) {
  const [target, setTarget] = useState(null) // { index, shot|null }
  const swap = job.swap
  const working = swap?.status === 'working'
  const scenes = job.scenes || []
  const openScene = target ? scenes.find((s) => s.index === target.index) : null
  const shotCount = scenes.reduce((n, s) => n + (s.shots?.length || 1), 0)

  // keep checking the job while the server re-renders
  useEffect(() => {
    if (!working) return undefined
    const t = setInterval(() => onRefresh?.(), 1500)
    return () => clearInterval(t)
  }, [working, onRefresh])

  if (!scenes.length) return null

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-zinc-900">Scenes &amp; shots</h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            {scenes.length} scenes · {shotCount} shots. Click any picture to swap it — only that scene is re-rendered.
          </p>
        </div>
        {working && (
          <span className="vp-chip vp-chip-accent" role="status"><Loader2 size={12} className="vp-spin" /> Re-rendering scene {swap.sceneIndex + 1}…</span>
        )}
        {swap?.status === 'done' && !working && <span className="vp-chip"><CheckCircle2 size={12} className="text-emerald-400" /> Video updated</span>}
        {swap?.status === 'failed' && (
          <span className="vp-chip" title={swap.error}><AlertCircle size={12} className="text-red-400" /> Swap failed — video unchanged</span>
        )}
      </div>

      <div className="space-y-3">
        {scenes.map((scene, i) => {
          const shots = scene.shots || []
          const sceneBusy = working && swap.sceneIndex === scene.index
          return (
            <div key={scene.index} className="rounded-xl border border-zinc-200 bg-white p-3 vp-rise" style={{ '--d': `${Math.min(i, 12) * 35}ms` }}>
              <div className="mb-2 flex items-start gap-2">
                <span className="mt-0.5 flex h-5 min-w-5 items-center justify-center rounded-md bg-violet-500/25 px-1.5 text-[10px] font-bold text-violet-400">{scene.index + 1}</span>
                <p className="line-clamp-2 flex-1 text-xs leading-snug text-zinc-600">{scene.text}</p>
                {shots.length > 1 && <span className="vp-chip shrink-0"><Scissors size={11} /> {shots.length} shots</span>}
              </div>
              {shots.length > 1 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {shots.map((sh, k) => (
                    <Tile
                      key={k}
                      job={job}
                      scene={scene}
                      shot={k}
                      busy={sceneBusy}
                      disabled={working}
                      badge={`${scene.index + 1}.${k + 1}`}
                      caption={`${sh.duration.toFixed(1)}s`}
                      onOpen={() => setTarget({ index: scene.index, shot: k })}
                    />
                  ))}
                </div>
              ) : (
                <div className="w-40">
                  <Tile job={job} scene={scene} busy={sceneBusy} disabled={working} onOpen={() => setTarget({ index: scene.index, shot: null })} />
                </div>
              )}
            </div>
          )
        })}
      </div>

      {openScene && (
        <SwapDrawer
          job={job}
          scene={openScene}
          shot={target.shot}
          onClose={() => setTarget(null)}
          onStarted={() => { setTarget(null); onRefresh?.() }}
        />
      )}
    </section>
  )
}
