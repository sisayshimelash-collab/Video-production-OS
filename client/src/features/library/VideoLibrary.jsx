import { useState, useEffect } from 'react';
import api from '../../lib/api';

export function VideoLibrary() {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    loadVideos();
  }, [page]);

  async function loadVideos() {
    try {
      setLoading(true);
      const response = await api.get(`/videos?page=${page}&limit=10`);
      setVideos(response.data.videos);
      setTotalPages(response.data.totalPages);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(jobId) {
    if (!confirm('Are you sure you want to delete this video? This cannot be undone.')) {
      return;
    }

    try {
      setDeleting(jobId);
      await api.delete(`/videos/${jobId}`);
      // Reload current page
      await loadVideos();
    } catch (err) {
      alert('Failed to delete video: ' + (err.response?.data?.error || err.message));
    } finally {
      setDeleting(null);
    }
  }

  function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
  }

  if (loading && videos.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-zinc-400">Loading videos...</div>
      </div>
    );
  }

  if (error && videos.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-red-600">Error: {error}</div>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-center space-y-2">
          <div className="text-sm text-zinc-400">No videos yet</div>
          <div className="text-xs text-zinc-300">Generated videos will appear here</div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Video Grid */}
      <div className="grid gap-4">
        {videos.map((video) => (
          <div
            key={video.jobId}
            className="bg-white border border-zinc-100 rounded-xl p-5 space-y-3"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-medium text-zinc-900 truncate">
                  {video.title}
                </h3>
                <div className="flex items-center gap-2 mt-1 text-xs text-zinc-400">
                  <span className="px-2 py-0.5 bg-zinc-50 rounded text-zinc-600">
                    {video.videoMode || 'documentary'}
                  </span>
                  <span>•</span>
                  <span>{formatFileSize(video.fileSize)}</span>
                  <span>•</span>
                  <span>{formatDate(video.createdAt)}</span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedVideo(video)}
                  className="px-3 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg transition-colors"
                >
                  Preview
                </button>
                <a
                  href={`http://localhost:3001${video.downloadUrl}`}
                  download
                  className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  Download
                </a>
                <button
                  onClick={() => handleDelete(video.jobId)}
                  disabled={deleting === video.jobId}
                  className="px-3 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                >
                  {deleting === video.jobId ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-4">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Previous
          </button>
          <span className="text-xs text-zinc-400">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="px-3 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      )}

      {/* Video Preview Modal */}
      {selectedVideo && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedVideo(null)}
        >
          <div
            className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-4">
              {/* Header */}
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-900">
                    {selectedVideo.title}
                  </h2>
                  <div className="text-sm text-zinc-400 mt-1">
                    {selectedVideo.videoMode} • {formatFileSize(selectedVideo.fileSize)}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedVideo(null)}
                  className="text-zinc-400 hover:text-zinc-600"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Video Player */}
              <div className="aspect-video bg-black rounded-lg overflow-hidden">
                <video
                  controls
                  autoPlay
                  className="w-full h-full"
                  src={`http://localhost:3001${selectedVideo.videoUrl}`}
                >
                  Your browser does not support the video tag.
                </video>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <a
                  href={`http://localhost:3001${selectedVideo.downloadUrl}`}
                  download
                  className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg text-center transition-colors"
                >
                  Download Video
                </a>
                <button
                  onClick={() => {
                    setSelectedVideo(null);
                    handleDelete(selectedVideo.jobId);
                  }}
                  className="px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
