import { useEffect, useState } from 'react'
import api from '../../lib/api'

const hex = (c, fallback) => (typeof c === 'string' && c.startsWith('0x') ? `#${c.slice(2)}` : fallback)

/** Pictured with the generated card's own palette + words, since cards have no image file. */
function CardArt({ asset }) {
  const d = asset?.componentData || {}
  const pal = d.palette || {}
  const quote = asset?.primitive === 'cited_quote'
  const headline = quote ? `“${d.quote || ''}”` : d.headline || 'Title card'
  return (
    <div
      className="w-full h-full flex flex-col justify-center px-4 text-left"
      style={{ background: `linear-gradient(135deg, ${hex(pal.bg, '#0b1220')}, ${hex(pal.bg2, '#1b2740')})` }}
    >
      <span className="block h-[3px] w-8 rounded-full mb-2" style={{ background: hex(pal.accent, '#f59e0b') }} />
      <span className={`${quote ? 'font-serif italic text-[11px]' : 'font-bold text-sm'} text-white leading-snug line-clamp-3`}>{headline}</span>
      {quote && d.speaker && <span className="mt-1 text-[10px] font-semibold" style={{ color: hex(pal.accent, '#f59e0b') }}>— {d.speaker}</span>}
    </div>
  )
}

/**
 * SceneThumb — authenticated preview of the scene's current visual.
 * `revision` changes after a swap so the image is fetched again.
 */
export function SceneThumb({ jobId, scene, shot = null, revision = 0 }) {
  const asset = (shot != null ? scene?.shots?.[shot]?.assets?.[0] : scene?.assets?.[0])
  const isCard = !asset || asset.type === 'primitive'
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (isCard) return undefined
    let objectUrl = null
    let cancelled = false
    api.get(`/jobs/${jobId}/scenes/${scene.index}/thumb`, { responseType: 'blob', params: shot != null ? { shot } : {} })
      .then(({ data }) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(data)
        setUrl(objectUrl)
        setFailed(false)
      })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [jobId, scene?.index, shot, revision, isCard, asset?.localPath, asset?.providerId])

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-zinc-100">
      {isCard ? <CardArt asset={asset} /> : url ? (
        <img src={url} alt="" className="absolute inset-0 w-full h-full object-cover vp-pop" />
      ) : failed ? (
        <div className="absolute inset-0 flex items-center justify-center text-[11px] text-zinc-500">No preview</div>
      ) : (
        <div className="absolute inset-0 vp-shimmer" />
      )}
    </div>
  )
}
