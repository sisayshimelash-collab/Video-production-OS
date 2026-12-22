import { useState, useEffect } from 'react';
import api, { fetchNiches } from '../../lib/api';

// Video Player Component with Auth
function VideoPlayer({ videoUrl }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let objectUrl = null;

    async function loadVideo() {
      try {
        setLoading(true);
        console.log('🎬 Loading video from:', videoUrl);
        
        // Fetch video with authentication
        const response = await api.get(videoUrl, {
          responseType: 'blob',
          timeout: 120000,
        });

        console.log('✅ Video loaded, size:', response.data.size);
        objectUrl = URL.createObjectURL(response.data);
        setBlobUrl(objectUrl);
        setError(null);
      } catch (err) {
        console.error('❌ Failed to load video:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadVideo();

    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [videoUrl]);

  if (loading) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-white text-sm">Loading video...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="text-red-400 text-sm">Error: {error}</div>
      </div>
    );
  }

  return (
    <video
      controls
      autoPlay
      className="w-full h-full"
      src={blobUrl}
    >
      Your browser does not support the video tag.
    </video>
  );
}

export function VideoLibrary() {
  const [videos, setVideos] = useState([]);
  const [niches, setNiches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedNiche, setSelectedNiche] = useState(null); // null = "All Videos"
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    loadNiches();
    // Always load videos when component mounts
    loadVideos();
  }, []);

  useEffect(() => {
    // Reload videos when selectedNiche changes, but skip initial load since we already load in the first useEffect
    if (selectedNiche !== null) {
      loadVideos();
    }
  }, [selectedNiche]);

  async function loadNiches() {
    try {
      const nichesData = await fetchNiches();
      setNiches(nichesData);
    } catch (err) {
      console.error('Failed to load niches:', err);
    }
  }

  async function loadVideos() {
    try {
      setLoading(true);
      const response = await api.get('/videos');
      console.log('📚 Videos loaded from API:', response.data.videos);
      console.log('📊 Total videos:', response.data.videos?.length || 0);
      console.log('🎬 Videos by mode:', response.data.videos?.reduce((acc, v) => {
        acc[v.videoMode || 'unknown'] = (acc[v.videoMode || 'unknown'] || 0) + 1;
        return acc;
      }, {}));
      setVideos(response.data.videos || []);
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
      await loadVideos();
    } catch (err) {
      alert('Failed to delete video: ' + (err.response?.data?.error || err.message));
    } finally {
      setDeleting(null);
    }
  }

  async function handleDownload(video) {
    try {
      console.log('📥 Downloading video:', video.title);
      
      // Use API client to download with auth
      const response = await api.get(video.downloadUrl, {
        responseType: 'blob',
        timeout: 120000,
      });

      // Create download link
      const blob = response.data;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${video.title}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      console.log('✅ Download initiated');
    } catch (err) {
      console.error('❌ Download failed:', err);
      alert('Failed to download video: ' + (err.response?.data?.message || err.message));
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

  // Get niche name from ID
  function getNicheName(nicheId) {
    const niche = niches.find(n => n.id === nicheId);
    return niche ? `${niche.icon} ${niche.name}` : 'Custom';
  }

  // Filter videos by selected niche
  const filteredVideos = selectedNiche === null 
    ? videos 
    : selectedNiche === 'all'
      ? videos
      : selectedNiche === 'custom'
        ? videos.filter(v => v.nicheId === null || v.nicheId === undefined)
        : videos.filter(v => v.nicheId === selectedNiche);

  // Debug logging
  if (selectedNiche !== null) {
    console.log('🔍 Filtering videos:', {
      selectedNiche,
      totalVideos: videos.length,
      filteredCount: filteredVideos.length,
      videoNicheIds: videos.map(v => ({ title: v.title, nicheId: v.nicheId }))
    });
  }

  // Group videos by niche for the overview
  const videosByNiche = videos.reduce((acc, video) => {
    // Handle custom videos (null nicheId) explicitly
    const nicheId = (video.nicheId === null || video.nicheId === undefined) ? 'custom' : video.nicheId;
    if (!acc[nicheId]) {
      acc[nicheId] = [];
    }
    acc[nicheId].push(video);
    return acc;
  }, {});

  if (loading && videos.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-slate-400">Loading library...</div>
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
          <div className="text-2xl">📚</div>
          <div className="text-sm text-slate-600 font-medium">No videos yet</div>
          <div className="text-xs text-slate-400">Generated videos will appear here</div>
        </div>
      </div>
    );
  }

  // Show niche selection view
  if (selectedNiche === null) {
    return (
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Video Library</h2>
            <p className="text-sm text-slate-500 mt-1">{videos.length} video{videos.length !== 1 ? 's' : ''} organized by niche</p>
          </div>
          <button
            onClick={() => {
              console.log('🔄 Manual refresh triggered');
              loadVideos();
            }}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 bg-white/80 backdrop-blur-sm hover:bg-white border border-slate-200/50 rounded-xl transition-all duration-200 hover:shadow-lg flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </button>
        </div>

        {/* All Videos Card */}
        <button
          onClick={() => setSelectedNiche('all')}
          className="w-full glass border border-white/50 rounded-2xl p-6 sm:p-8 hover:shadow-xl transition-all duration-300 hover:scale-[1.02] text-left group"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center text-3xl shadow-lg group-hover:scale-110 transition-transform">
                📚
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                  All Videos
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  {videos.length} video{videos.length !== 1 ? 's' : ''} across all niches
                </p>
              </div>
            </div>
            <svg className="w-6 h-6 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-1 transition-all" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </button>

        {/* Niche Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {niches.map((niche) => {
            const nicheVideos = videosByNiche[niche.id] || [];
            if (nicheVideos.length === 0) return null;

            return (
              <button
                key={niche.id}
                onClick={() => setSelectedNiche(niche.id)}
                className="glass border border-white/50 rounded-xl p-6 hover:shadow-xl transition-all duration-300 hover:scale-[1.02] text-left group"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-2xl shadow-lg group-hover:scale-110 transition-transform">
                      {niche.icon}
                    </div>
                    <div className="flex-1">
                      <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                        {niche.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {nicheVideos.length} video{nicheVideos.length !== 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>
                  <svg className="w-5 h-5 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-1 transition-all flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </button>
            );
          })}

          {/* Custom Videos (no niche) */}
          {videosByNiche['custom'] && videosByNiche['custom'].length > 0 && (
            <button
              onClick={() => setSelectedNiche('custom')}
              className="glass border border-white/50 rounded-xl p-6 hover:shadow-xl transition-all duration-300 hover:scale-[1.02] text-left group"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-gray-500 to-gray-600 flex items-center justify-center text-2xl shadow-lg group-hover:scale-110 transition-transform">
                    ✏️
                  </div>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      Custom Videos
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {videosByNiche['custom'].length} video{videosByNiche['custom'].length !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
                <svg className="w-5 h-5 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-1 transition-all flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Show filtered videos view
  return (
    <div className="space-y-6">
      {/* Back Button & Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => setSelectedNiche(null)}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 bg-white/80 backdrop-blur-sm hover:bg-white border border-slate-200/50 rounded-xl transition-all duration-200 hover:shadow-lg"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Back to Niches
        </button>
        <div className="flex-1">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            {selectedNiche === 'all' ? '📚 All Videos' : 
             selectedNiche === 'custom' ? '✏️ Custom Videos' : 
             getNicheName(selectedNiche)}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {filteredVideos.length} video{filteredVideos.length !== 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {/* Video Grid */}
      {filteredVideos.length === 0 ? (
        <div className="flex items-center justify-center py-20">
          <div className="text-center space-y-2">
            <div className="text-2xl">🎬</div>
            <div className="text-sm text-slate-600 font-medium">No videos in this niche</div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredVideos.map((video) => (
            <div
              key={video.jobId}
              className="glass border border-white/50 rounded-xl p-5 hover:shadow-lg transition-all duration-200 space-y-3"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 truncate">
                    {video.title}
                  </h3>
                  <div className="flex items-center gap-2 mt-2 text-xs text-slate-500 flex-wrap">
                    <span className="px-2 py-0.5 bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200/50 rounded-full text-indigo-700 font-medium">
                      {video.videoMode || 'documentary'}
                    </span>
                    <span>•</span>
                    <span>{formatFileSize(video.fileSize)}</span>
                    <span>•</span>
                    <span>{formatDate(video.createdAt)}</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => setSelectedVideo(video)}
                    className="px-3 py-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                  >
                    Preview
                  </button>
                  <button
                    onClick={() => handleDownload(video)}
                    className="px-3 py-1.5 text-xs font-medium text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                  >
                    Download
                  </button>
                  <button
                    onClick={() => handleDelete(video.jobId)}
                    disabled={deleting === video.jobId}
                    className="px-3 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {deleting === video.jobId ? '...' : 'Delete'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Video Preview Modal */}
      {selectedVideo && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedVideo(null)}
        >
          <div
            className="glass border border-white/50 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-4">
              {/* Header */}
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {selectedVideo.title}
                  </h2>
                  <div className="text-sm text-slate-500 mt-1">
                    {selectedVideo.videoMode} • {formatFileSize(selectedVideo.fileSize)}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedVideo(null)}
                  className="text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Video Player */}
              <div className="aspect-video bg-black rounded-xl overflow-hidden shadow-2xl">
                <VideoPlayer videoUrl={selectedVideo.videoUrl} />
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDownload(selectedVideo)}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-purple-500 hover:shadow-lg hover:shadow-indigo-500/50 rounded-xl text-center transition-all duration-200"
                >
                  Download Video
                </button>
                <button
                  onClick={() => {
                    setSelectedVideo(null);
                    handleDelete(selectedVideo.jobId);
                  }}
                  className="px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 rounded-xl transition-colors"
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
