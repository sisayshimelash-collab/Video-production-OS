import { useEffect, useState } from 'react'
import api from '../../lib/api'

function CopyButton({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      setTimeout(() => setDone(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }
  return (
    <button type="button" onClick={copy} className="text-[11px] text-zinc-500 hover:text-zinc-900 underline underline-offset-2">
      {done ? 'Copied' : label}
    </button>
  )
}

/**
 * PublishKit — YouTube title options, description, tags and the generated
 * thumbnail for a completed job. Everything is copy-ready.
 */
export function PublishKit({ job }) {
  const meta = job?.metadata
  const [thumbUrl, setThumbUrl] = useState(null)

  useEffect(() => {
    if (!job?.thumbnailPath) return undefined
    let url = null
    let cancelled = false
    api.get(`/jobs/${job.id}/thumbnail`, { responseType: 'blob' })
      .then(({ data }) => {
        if (cancelled) return
        url = URL.createObjectURL(data)
        setThumbUrl(url)
      })
      .catch(() => {})
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [job?.id, job?.thumbnailPath])

  if (!meta && !job?.thumbnailPath) return null

  return (
    <div className="mt-4 border border-zinc-200 rounded-lg p-4 space-y-4 bg-white">
      <h3 className="text-sm font-semibold text-zinc-800">Ready to publish</h3>

      {thumbUrl && (
        <div className="space-y-1">
          <img src={thumbUrl} alt="Generated thumbnail" className="w-full max-w-md rounded-md border border-zinc-200" />
          <a href={thumbUrl} download={`thumbnail_${job.id.slice(0, 8)}.jpg`} className="text-[11px] text-zinc-500 hover:text-zinc-900 underline underline-offset-2">
            Download thumbnail
          </a>
        </div>
      )}

      {meta && (
        <>
          <section className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500">Title</span>
              <CopyButton text={meta.title} />
            </div>
            <p className="text-sm text-zinc-900">{meta.title}</p>
            {meta.titleOptions?.length > 1 && (
              <ul className="text-xs text-zinc-500 space-y-0.5 list-disc pl-4">
                {meta.titleOptions.slice(1).map((t) => <li key={t}>{t} <CopyButton text={t} /></li>)}
              </ul>
            )}
          </section>

          <section className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500">Description</span>
              <CopyButton text={meta.description} />
            </div>
            <pre className="text-xs text-zinc-700 whitespace-pre-wrap font-sans max-h-48 overflow-auto bg-zinc-50 rounded p-2">{meta.description}</pre>
          </section>

          {meta.tags?.length > 0 && (
            <section className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500">Tags</span>
                <CopyButton text={meta.tags.join(', ')} />
              </div>
              <p className="text-xs text-zinc-700">{meta.tags.join(', ')}</p>
            </section>
          )}
        </>
      )}
      <p className="text-[11px] text-zinc-400">Review before publishing. Quote credits are included in the description.</p>
    </div>
  )
}
