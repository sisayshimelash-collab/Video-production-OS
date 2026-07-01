/**
 * VideoPreview — shows the completed video with a download button.
 * Only rendered when job.status === 'COMPLETE'.
 *
 * Uses the browser's native <video> element with range-request
 * support from the server for seeking.
 *
 * @param {Object} job - Full job object with outputPath set
 */
export function VideoPreview({ job }) {
  if (!job || job.status !== 'COMPLETE') return null

  const videoSrc = `/api/jobs/${job.id}/video`
  const downloadName = `video_${job.id.slice(0, 8)}.mp4`

  return (
    <div className="space-y-3">
      <div className="aspect-video bg-zinc-900 rounded-lg overflow-hidden">
        <video
          key={job.id}
          src={videoSrc}
          controls
          className="w-full h-full"
          preload="metadata"
        >
          Your browser does not support the video element.
        </video>
      </div>

      <div className="flex items-center justify-between">
        <div className="text-xs text-zinc-400">
          {job.scenes.length} scene{job.scenes.length !== 1 ? 's' : ''} ·{' '}
          ~{Math.round(job.scenes.reduce((s, sc) => s + sc.durationHint, 0))}s
        </div>
        <a
          href={videoSrc}
          download={downloadName}
          className="
            text-xs font-medium px-3 py-1.5
            bg-zinc-900 text-white rounded-md
            hover:bg-zinc-700 transition-colors
          "
        >
          Download MP4
        </a>
      </div>
    </div>
  )
}
