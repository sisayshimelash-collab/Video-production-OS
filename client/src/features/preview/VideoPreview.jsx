import { useState, useEffect } from 'react';
import api from '../../lib/api';
import { PublishKit } from './PublishKit';

/**
 * VideoPreview — shows the completed video with a download button.
 * Only rendered when job.status === 'COMPLETE'.
 *
 * Uses authenticated API client to fetch video and creates blob URL.
 *
 * @param {Object} job - Full job object with outputPath set
 */
export function VideoPreview({ job }) {
  const [videoUrl, setVideoUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  console.log('🎬 VideoPreview mounted, job:', {
    id: job?.id,
    status: job?.status,
    hasScenes: !!job?.scenes,
  });

  useEffect(() => {
    if (!job || job.status !== 'COMPLETE') {
      console.log('⏸️ VideoPreview: Job not complete', { 
        hasJob: !!job, 
        status: job?.status 
      });
      return;
    }

    let objectUrl = null;

    const loadVideo = async () => {
      try {
        setLoading(true);
        setError(null);

        console.log('🎬 Loading video for job:', job.id);

        // Use API client (which has auth interceptors)
        // Increase timeout for large videos and handle blob response
        const response = await api.get(`/jobs/${job.id}/video`, {
          responseType: 'blob',  // Important: tell axios to handle as blob
          timeout: 120000, // 2 minutes for large video files
        });

        console.log('✅ Video loaded, size:', response.data.size, 'bytes');

        // Create blob URL from response
        objectUrl = URL.createObjectURL(response.data);
        setVideoUrl(objectUrl);
      } catch (err) {
        console.error('❌ Error loading video:', err);
        setError(err.response?.data?.message || err.message || 'Failed to load video');
      } finally {
        setLoading(false);
      }
    };

    loadVideo();

    // Cleanup blob URL on unmount
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  // reload only when the file can have changed — not on every status poll
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id, job?.status, job?.videoRevision]);

  if (!job || job.status !== 'COMPLETE') return null;

  const downloadName = `video_${job.id.slice(0, 8)}.mp4`;

  const handleDownload = async () => {
    try {
      console.log('📥 Downloading video for job:', job.id);

      // Use API client for download too
      const response = await api.get(`/jobs/${job.id}/video`, {
        responseType: 'blob',
        timeout: 120000, // 2 minutes for large files
      });

      // Create download link
      const blob = response.data;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      console.log('✅ Download initiated');
    } catch (err) {
      console.error('❌ Error downloading video:', err);
      alert(`Failed to download video: ${err.response?.data?.message || err.message}`);
    }
  };

  return (
    <div className="space-y-3">
      <div className="aspect-video bg-zinc-900 rounded-lg overflow-hidden">
        {loading && (
          <div className="w-full h-full flex items-center justify-center text-zinc-400">
            <div className="text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-white mb-2"></div>
              <p className="text-sm">Loading video...</p>
            </div>
          </div>
        )}

        {error && (
          <div className="w-full h-full flex items-center justify-center text-red-400">
            <div className="text-center p-4">
              <svg className="w-12 h-12 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm font-medium">{error}</p>
              <button 
                onClick={() => window.location.reload()} 
                className="mt-2 text-xs text-blue-400 hover:text-blue-300"
              >
                Refresh page
              </button>
            </div>
          </div>
        )}

        {videoUrl && !loading && !error && (
          <video
            key={job.id}
            src={videoUrl}
            controls
            className="w-full h-full"
            preload="metadata"
          >
            Your browser does not support the video element.
          </video>
        )}
      </div>

      <div className="flex items-center justify-between">
        <div className="text-xs text-zinc-400">
          {job.scenes?.length || 0} scene{job.scenes?.length !== 1 ? 's' : ''} ·{' '}
          ~{Math.round(job.scenes?.reduce((s, sc) => s + sc.durationHint, 0) || 0)}s
        </div>
        <button
          onClick={handleDownload}
          disabled={loading || error}
          className="
            text-xs font-medium px-3 py-1.5
            bg-zinc-900 text-white rounded-md
            hover:bg-zinc-700 transition-colors
            disabled:opacity-50 disabled:cursor-not-allowed
          "
        >
          Download MP4
        </button>
      </div>

      <PublishKit job={job} />
    </div>
  );
}
