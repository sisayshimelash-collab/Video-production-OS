import { useEffect, useState } from 'react'
import { Replace, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'
import { SceneThumb } from './SceneThumb'
import { sourceLabel } from './sourceLabel'
import { SwapDrawer } from './SwapDrawer'

/**
 * SceneEditor — every scene of a finished video with its visual; click one to swap it.
 * The server re-renders only that scene (the rest are reused), so a swap takes seconds.
 */
export function SceneEditor({ job, onRefresh }) {
  const [openIndex, setOpenIndex] = useState(null)
  const swap = job.swap
  const working = swap?.status === 'working'
  const scenes = job.scenes || []
  const openScene = scenes.find((s) => s.index === openIndex)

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
          <h3 className="text-base font-semibold text-zinc-900">Scenes</h3>
          <p className="mt-0.5 text-xs text-zinc-500">Not happy with a visual? Click a scene to swap it. Only that scene is re-rendered.</p>
        </div>
        {working && (
          <span className="vp-chip vp-chip-accent" role="status"><Loader2 size={12} className="vp-spin" /> Re-rendering scene {swap.sceneIndex + 1}…</span>
        )}
        {swap?.status === 'done' && !working && <span className="vp-chip"><CheckCircle2 size={12} className="text-emerald-400" /> Video updated</span>}
        {swap?.status === 'failed' && (
          <span className="vp-chip" title={swap.error}><AlertCircle size={12} className="text-red-400" /> Swap failed — video unchanged</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {scenes.map((scene, i) => {
          const asset = scene.assets?.[0]
          const busy = working && swap.sceneIndex === scene.index
          return (
            <button
              key={scene.index}
              type="button"
              disabled={working}
              onClick={() => setOpenIndex(scene.index)}
              className="group relative rounded-xl border border-zinc-200 bg-white p-2 text-left vp-lift vp-rise disabled:opacity-60 disabled:cursor-not-allowed"
              style={{ '--d': `${Math.min(i, 12) * 35}ms` }}
            >
              <div className="relative">
                <SceneThumb jobId={job.id} scene={scene} revision={job.videoRevision || 0} />
                <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur">{scene.index + 1}</span>
                {busy ? (
                  <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/55 backdrop-blur-sm"><Loader2 className="vp-spin text-white" size={22} /></span>
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-violet-600/0 text-white opacity-0 transition group-hover:bg-black/45 group-hover:opacity-100 group-focus-visible:opacity-100">
                    <span className="vp-btn vp-btn-primary vp-btn-sm"><Replace size={14} /> Change</span>
                  </span>
                )}
              </div>
              <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-zinc-600">{scene.text}</p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className={`vp-chip ${asset?.source === 'user_swap' ? 'vp-chip-accent' : ''}`}>{sourceLabel(asset)}</span>
              </div>
            </button>
          )
        })}
      </div>

      {openScene && (
        <SwapDrawer
          job={job}
          scene={openScene}
          onClose={() => setOpenIndex(null)}
          onStarted={() => { setOpenIndex(null); onRefresh?.() }}
        />
      )}
    </section>
  )
}
