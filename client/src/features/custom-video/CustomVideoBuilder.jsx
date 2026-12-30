import { useState, useEffect, useRef } from 'react';
import { Plus, X, Upload, Play, Film, Image as ImageIcon, Loader2, Check, AlertCircle, Mic, Download, Video, Pause, SkipBack, SkipForward } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';

// Video Editor Component with Preview and Timeline
function VideoEditor({ videoFile, scene, onUpdate, disabled }) {
  const { getAccessToken } = useAuth(); // Add auth hook
  const videoRef = useRef(null);
  const timelineRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDraggingStart, setIsDraggingStart] = useState(false);
  const [isDraggingEnd, setIsDraggingEnd] = useState(false);
  const [videoUrl, setVideoUrl] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loading, setLoading] = useState(true);

  // Load video file as blob URL
  useEffect(() => {
    if (videoFile && videoFile.path) {
      // Create blob URL from uploaded file path
      const loadVideo = async () => {
        try {
          setLoading(true);
          setLoadError(null);
          console.log('🎬 Loading video preview:', videoFile.path);
          const token = await getAccessToken();
          
          // Use the api client for proper base URL
          const response = await fetch(`http://localhost:3001/api/custom-scenes/preview?path=${encodeURIComponent(videoFile.path)}`, {
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
          
          if (response.ok) {
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            setVideoUrl(url);
            setLoading(false);
            console.log('✅ Video loaded successfully');
          } else {
            const errorText = await response.text();
            console.error('❌ Failed to load video:', response.status, errorText);
            setLoadError(`Failed to load video: ${response.status}`);
            setLoading(false);
          }
        } catch (err) {
          console.error('❌ Failed to load video preview:', err);
          setLoadError(err.message);
          setLoading(false);
        }
      };
      loadVideo();
      
      return () => {
        if (videoUrl) {
          URL.revokeObjectURL(videoUrl);
        }
      };
    }
  }, [videoFile, getAccessToken]);

  // Update current time as video plays
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      setCurrentTime(video.currentTime);
    };

    const handleLoadedMetadata = () => {
      setDuration(video.duration);
      // Set initial trim end if not set
      if (scene.trimEnd === null) {
        onUpdate({ trimEnd: video.duration });
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('loadedmetadata', handleLoadedMetadata);

    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };
  }, [videoUrl]);

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
    } else {
      video.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (e) => {
    const timeline = timelineRef.current;
    const video = videoRef.current;
    if (!timeline || !video || duration === 0) return;

    const rect = timeline.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, x / rect.width));
    const time = percent * duration;
    
    video.currentTime = time;
    setCurrentTime(time);
  };

  const handleTrimStartDrag = (e) => {
    if (!isDraggingStart || duration === 0) return;

    const timeline = timelineRef.current;
    if (!timeline) return;

    const rect = timeline.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, x / rect.width));
    const time = percent * duration;

    // Ensure start < end
    const maxStart = (scene.trimEnd || duration) - 0.1;
    const newStart = Math.min(time, maxStart);
    
    onUpdate({ trimStart: Math.max(0, newStart) });
    
    // Update video position
    if (videoRef.current) {
      videoRef.current.currentTime = newStart;
    }
  };

  const handleTrimEndDrag = (e) => {
    if (!isDraggingEnd || duration === 0) return;

    const timeline = timelineRef.current;
    if (!timeline) return;

    const rect = timeline.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, x / rect.width));
    const time = percent * duration;

    // Ensure end > start
    const minEnd = scene.trimStart + 0.1;
    const newEnd = Math.max(time, minEnd);
    
    onUpdate({ trimEnd: Math.min(duration, newEnd) });
    
    // Update video position
    if (videoRef.current) {
      videoRef.current.currentTime = newEnd;
    }
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (isDraggingStart) {
        handleTrimStartDrag(e);
      } else if (isDraggingEnd) {
        handleTrimEndDrag(e);
      }
    };

    const handleMouseUp = () => {
      setIsDraggingStart(false);
      setIsDraggingEnd(false);
    };

    if (isDraggingStart || isDraggingEnd) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);

      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDraggingStart, isDraggingEnd, duration, scene]);

  const formatTime = (seconds) => {
    if (isNaN(seconds) || seconds === Infinity) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const trimStartPercent = duration > 0 ? (scene.trimStart / duration) * 100 : 0;
  const trimEndPercent = duration > 0 ? ((scene.trimEnd || duration) / duration) * 100 : 100;
  const currentPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center h-48 bg-red-900/20 border border-red-500/30 rounded-lg p-4">
        <AlertCircle className="w-8 h-8 text-red-400 mb-2" />
        <p className="text-red-400 text-sm font-medium">Failed to load video preview</p>
        <p className="text-red-300/60 text-xs mt-1">{loadError}</p>
        <p className="text-gray-400 text-xs mt-2">You can still generate - preview just won't work</p>
      </div>
    );
  }

  if (loading || !videoUrl) {
    return (
      <div className="flex items-center justify-center h-48 bg-slate-800/50 rounded-lg">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 text-amber-500 animate-spin" />
          <span className="text-sm text-gray-400">Loading video preview...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Video Preview */}
      <div className="relative bg-black rounded-lg overflow-hidden" style={{ aspectRatio: '16/9' }}>
        <video
          ref={videoRef}
          src={videoUrl}
          className="w-full h-full object-contain"
          onEnded={() => setIsPlaying(false)}
        />
        
        {/* Play/Pause Overlay */}
        {!isPlaying && (
          <div 
            className="absolute inset-0 flex items-center justify-center bg-black/20 cursor-pointer hover:bg-black/30 transition-colors"
            onClick={togglePlayPause}
          >
            <div className="w-16 h-16 rounded-full bg-amber-500/90 flex items-center justify-center">
              <Play className="w-8 h-8 text-white ml-1" />
            </div>
          </div>
        )}
      </div>

      {/* Playback Controls */}
      <div className="flex items-center gap-3 px-2">
        <button
          onClick={togglePlayPause}
          disabled={disabled}
          className="p-2 bg-amber-500 hover:bg-amber-600 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isPlaying ? <Pause className="w-5 h-5 text-white" /> : <Play className="w-5 h-5 text-white" />}
        </button>

        <span className="text-sm text-gray-400 font-mono">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>

        <button
          onClick={() => {
            if (videoRef.current) {
              videoRef.current.currentTime = scene.trimStart;
            }
          }}
          disabled={disabled}
          className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors disabled:opacity-50"
          title="Jump to trim start"
        >
          <SkipBack className="w-4 h-4 text-white" />
        </button>

        <button
          onClick={() => {
            if (videoRef.current) {
              videoRef.current.currentTime = scene.trimEnd || duration;
            }
          }}
          disabled={disabled}
          className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors disabled:opacity-50"
          title="Jump to trim end"
        >
          <SkipForward className="w-4 h-4 text-white" />
        </button>
      </div>

      {/* Timeline with Trim Handles */}
      <div className="space-y-2">
        <label className="text-sm font-medium text-gray-300">Timeline & Trim</label>
        <div 
          ref={timelineRef}
          className="relative h-16 bg-slate-800 rounded-lg cursor-pointer select-none"
          onClick={handleSeek}
        >
          {/* Trimmed out regions (grayed out) */}
          <div 
            className="absolute top-0 left-0 h-full bg-slate-900/70"
            style={{ width: `${trimStartPercent}%` }}
          />
          <div 
            className="absolute top-0 right-0 h-full bg-slate-900/70"
            style={{ width: `${100 - trimEndPercent}%` }}
          />

          {/* Active region */}
          <div 
            className="absolute top-0 h-full bg-gradient-to-r from-green-500/20 to-blue-500/20"
            style={{ 
              left: `${trimStartPercent}%`, 
              width: `${trimEndPercent - trimStartPercent}%` 
            }}
          />

          {/* Current time indicator */}
          <div 
            className="absolute top-0 w-0.5 h-full bg-amber-500 z-10"
            style={{ left: `${currentPercent}%` }}
          >
            <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-3 h-3 bg-amber-500 rounded-full" />
          </div>

          {/* Trim Start Handle */}
          <div 
            className="absolute top-0 h-full w-2 bg-green-500 cursor-ew-resize z-20 hover:w-3 transition-all group"
            style={{ left: `${trimStartPercent}%` }}
            onMouseDown={(e) => {
              e.stopPropagation();
              setIsDraggingStart(true);
            }}
          >
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-8 bg-green-500 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="text-white text-xs font-bold">[</span>
            </div>
          </div>

          {/* Trim End Handle */}
          <div 
            className="absolute top-0 h-full w-2 bg-red-500 cursor-ew-resize z-20 hover:w-3 transition-all group"
            style={{ left: `${trimEndPercent}%` }}
            onMouseDown={(e) => {
              e.stopPropagation();
              setIsDraggingEnd(true);
            }}
          >
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-8 bg-red-500 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="text-white text-xs font-bold">]</span>
            </div>
          </div>

          {/* Time markers */}
          <div className="absolute bottom-1 left-2 text-xs text-gray-500 font-mono">
            {formatTime(scene.trimStart)}
          </div>
          <div className="absolute bottom-1 right-2 text-xs text-gray-500 font-mono">
            {formatTime(scene.trimEnd || duration)}
          </div>
        </div>

        <div className="flex items-start gap-2 text-xs text-gray-400">
          <span className="text-green-400">●</span>
          <span>Drag green handle to set trim start • Drag red handle to set trim end • Click timeline to seek</span>
        </div>
      </div>
    </div>
  );
}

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
      <div className="w-full h-full flex items-center justify-center bg-black rounded-xl">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
          <span className="text-white text-sm">Loading video...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-black rounded-xl">
        <div className="text-red-400 text-sm">Error: {error}</div>
      </div>
    );
  }

  return (
    <video
      controls
      controlsList="nodownload"
      autoPlay
      className="w-full h-full rounded-xl"
      src={blobUrl}
      style={{ 
        display: 'block',
        maxWidth: '100%',
        maxHeight: '100%',
        objectFit: 'contain'
      }}
    >
      Your browser does not support the video tag.
    </video>
  );
}

/**
 * Available TTS provider options
 */
const TTS_PROVIDERS = [
  {
    value: 'edge-tts',
    label: 'Edge-TTS (Microsoft)',
    badge: 'Free · 100+ Voices',
  },
  {
    value: 'fish-audio',
    label: 'Fish Audio FREE',
    badge: 'Free · Premium Quality',
  },
];

/**
 * Available edge-tts voice options
 */
const EDGE_VOICE_OPTIONS = [
  {
    value: 'en-US-BrianNeural',
    label: 'Microsoft Brian (US Male)',
    badge: 'Recommended',
  },
  {
    value: 'en-US-AndrewNeural',
    label: 'Microsoft Andrew (US Male)',
  },
  {
    value: 'en-US-ChristopherNeural',
    label: 'Microsoft Christopher (US Male)',
  },
  {
    value: 'en-US-AriaNeural',
    label: 'Microsoft Aria (US Female)',
  },
  {
    value: 'en-US-JennyNeural',
    label: 'Microsoft Jenny (US Female)',
  },
];

/**
 * Available Fish Audio voice options
 */
const FISH_VOICE_OPTIONS = [
  {
    value: '3cd5d89dd17a4709903c79ee8f6334ec',
    label: 'Nightmare',
  },
  {
    value: 'c5f56a6cc2ec4fa8920cb4c5889a3fb7',
    label: 'SLAX',
  },
  {
    value: '5b5fab5900434a559c1a510dfba9289a',
    label: 'Explainer',
  },
  {
    value: '5ff8e1e9dca74af9979d00e126b52cbe',
    label: 'Engaging Narrator',
  },
  {
    value: '1d52151a55eb4878a997bd06e816b5f6',
    label: 'Alex',
  },
];

const DEFAULT_TTS_PROVIDER = 'edge-tts';
const DEFAULT_EDGE_VOICE = EDGE_VOICE_OPTIONS[0].value;
const DEFAULT_FISH_VOICE = FISH_VOICE_OPTIONS[0].value;

export default function CustomVideoBuilder() {
  const { getAccessToken } = useAuth(); // Get the token refresh function
  const [scenes, setScenes] = useState([{ 
    id: Date.now(), 
    text: '', 
    file: null, 
    fileType: null, 
    uploading: false,
    // Video editing options
    speed: 1.0,      // Playback speed (0.5x - 2x)
    trimStart: 0,    // Trim start in seconds
    trimEnd: null    // Trim end in seconds (null = no trim)
  }]);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [error, setError] = useState(null);
  const [focusedUploadId, setFocusedUploadId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [completedVideo, setCompletedVideo] = useState(null); // Store completed video info
  
  // Voice settings
  const [ttsProvider, setTtsProvider] = useState(DEFAULT_TTS_PROVIDER);
  const [voiceModel, setVoiceModel] = useState(DEFAULT_EDGE_VOICE);

  // Update voiceModel when provider changes
  const handleProviderChange = (newProvider) => {
    setTtsProvider(newProvider);
    if (newProvider === 'fish-audio') {
      setVoiceModel(DEFAULT_FISH_VOICE);
    } else {
      setVoiceModel(DEFAULT_EDGE_VOICE);
    }
  };

  const addScene = () => {
    setScenes([...scenes, { 
      id: Date.now(), 
      text: '', 
      file: null, 
      fileType: null, 
      uploading: false,
      speed: 1.0,
      trimStart: 0,
      trimEnd: null
    }]);
  };

  const removeScene = (id) => {
    if (scenes.length === 1) return; // Keep at least one scene
    setScenes(scenes.filter(s => s.id !== id));
  };

  const updateSceneText = (id, text) => {
    setScenes(scenes.map(s => s.id === id ? { ...s, text } : s));
  };

  const updateSceneSpeed = (id, speed) => {
    setScenes(scenes.map(s => s.id === id ? { ...s, speed: parseFloat(speed) } : s));
  };

  const updateSceneTrimStart = (id, trimStart) => {
    setScenes(scenes.map(s => s.id === id ? { ...s, trimStart: parseFloat(trimStart) || 0 } : s));
  };

  const updateSceneTrimEnd = (id, trimEnd) => {
    setScenes(scenes.map(s => s.id === id ? { ...s, trimEnd: trimEnd ? parseFloat(trimEnd) : null } : s));
  };

  const handleFileUpload = async (sceneId, file) => {
    if (!file) return;

    // Validate file type
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 
                       'video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/x-matroska', 'video/webm'];
    
    if (!validTypes.includes(file.type)) {
      alert('Invalid file type. Please upload an image (jpg, png, gif, webp) or video (mp4, mov, avi, mkv, webm)');
      return;
    }

    // Validate file size (500MB max)
    if (file.size > 500 * 1024 * 1024) {
      alert('File too large. Maximum size is 500MB');
      return;
    }

    // Mark scene as uploading
    setScenes(scenes.map(s => s.id === sceneId ? { ...s, uploading: true } : s));

    try {
      const formData = new FormData();
      formData.append('file', file);

      // Get fresh token (automatically refreshes if expired)
      const token = await getAccessToken();
      
      const response = await fetch('/api/custom-scenes/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
          // Don't set Content-Type - browser will set it with boundary
        },
        body: formData
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Upload failed');
      }

      const data = await response.json();
      const { filePath, fileName, fileType, fileSize } = data;

      // Update scene with uploaded file info
      setScenes(scenes.map(s => 
        s.id === sceneId 
          ? { 
              ...s, 
              file: { name: fileName, path: filePath, size: fileSize },
              fileType: fileType,
              uploading: false,
              // Reset trim if it was a new upload
              trimStart: 0,
              trimEnd: null
            } 
          : s
      ));

    } catch (err) {
      console.error('Upload failed:', err);
      alert('Failed to upload file: ' + err.message);
      setScenes(scenes.map(s => s.id === sceneId ? { ...s, uploading: false } : s));
    }
  };

  // Handle paste events for image upload
  const handlePaste = async (sceneId, e) => {
    e.preventDefault();
    
    const items = e.clipboardData?.items;
    if (!items) return;

    // Look for image in clipboard
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      
      if (item.type.indexOf('image') !== -1) {
        const file = item.getAsFile();
        if (file) {
          console.log('📋 Pasted image:', file.name, file.type, file.size);
          await handleFileUpload(sceneId, file);
        }
        break;
      }
    }
  };

  // Handle drag and drop
  const handleDrop = async (sceneId, e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(null);
    
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      await handleFileUpload(sceneId, files[0]);
    }
  };

  const handleDragOver = (sceneId, e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(sceneId);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(null);
  };

  const validateScenes = () => {
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      
      if (!scene.text || scene.text.trim().length < 5) {
        return `Scene ${i + 1}: Please enter at least 5 characters of text`;
      }
      
      if (!scene.file) {
        return `Scene ${i + 1}: Please upload an image or video`;
      }
    }
    
    return null;
  };

  const handleGenerate = async () => {
    // Validate all scenes
    const validationError = validateScenes();
    if (validationError) {
      alert(validationError);
      return;
    }

    setGenerating(true);
    setError(null);
    setProgress({ stage: 'preparing', percent: 0, message: 'Preparing video generation...' });

    try {
      // Prepare scenes data
      const scenesData = scenes.map(scene => ({
        text: scene.text,
        filePath: scene.file.path,
        fileType: scene.fileType,
        // Video editing options
        speed: scene.speed || 1.0,
        trimStart: scene.trimStart || 0,
        trimEnd: scene.trimEnd || null
      }));

      // Create job with custom scenes
      const response = await api.post('/jobs', {
        customScenes: true,
        scenes: scenesData,
        ttsProvider: ttsProvider,
        voiceModel: voiceModel
      });

      const job = response.data;
      setJobId(job.id);

      // Poll for progress
      pollJobProgress(job.id);

    } catch (err) {
      console.error('Generation failed:', err);
      setError(err.response?.data?.error || err.message);
      setGenerating(false);
    }
  };

  const pollJobProgress = async (id) => {
    const interval = setInterval(async () => {
      try {
        const response = await api.get(`/jobs/${id}`);
        const job = response.data;

        setProgress(job.progress);

        if (job.status === 'COMPLETE') {
          clearInterval(interval);
          setGenerating(false);
          
          // Fetch video details to get download/stream URLs
          try {
            const videoResponse = await api.get(`/videos/${id}`);
            const video = videoResponse.data;
            setCompletedVideo(video);
            console.log('✅ Video ready:', video);
          } catch (err) {
            console.error('Failed to fetch video details:', err);
            alert('Video generated successfully! Find it in the Video Library.');
          }
          
        } else if (job.status === 'FAILED') {
          clearInterval(interval);
          setGenerating(false);
          setError(job.error?.message || 'Video generation failed');
        }
      } catch (err) {
        console.error('Failed to fetch job status:', err);
        clearInterval(interval);
        setGenerating(false);
        setError('Failed to check job status');
      }
    }, 2000); // Poll every 2 seconds
  };

  const handleCreateNew = () => {
    setCompletedVideo(null);
    setScenes([{ 
      id: Date.now(), 
      text: '', 
      file: null, 
      fileType: null, 
      uploading: false,
      speed: 1.0,
      trimStart: 0,
      trimEnd: null
    }]);
    setJobId(null);
    setProgress(null);
    setError(null);
  };

  const handleDownload = async () => {
    if (!completedVideo) return;

    try {
      console.log('📥 Downloading video:', completedVideo.title);
      
      const response = await api.get(completedVideo.downloadUrl, {
        responseType: 'blob',
        timeout: 120000,
      });

      const blob = response.data;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${completedVideo.title.replace(/[^a-z0-9]/gi, '_')}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      console.log('✅ Download initiated');
    } catch (err) {
      console.error('❌ Download failed:', err);
      alert('Failed to download video: ' + (err.response?.data?.message || err.message));
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <div className="max-w-5xl mx-auto p-6">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <Film className="w-8 h-8 text-amber-500" />
          <h1 className="text-3xl font-bold text-white">Custom Video Builder</h1>
        </div>
        <p className="text-gray-400">
          Create professional videos scene-by-scene with your own images/videos and custom narration
        </p>
      </div>

      {/* Completed Video Preview */}
      {completedVideo && (
        <div className="mb-8 bg-gradient-to-br from-green-900/30 to-emerald-900/30 backdrop-blur-sm border border-green-500/30 rounded-xl p-6 shadow-xl">
          <div className="flex items-center gap-3 mb-6">
            <Check className="w-6 h-6 text-green-400" />
            <h2 className="text-xl font-semibold text-white">Video Ready! 🎉</h2>
          </div>

          {/* Video Player */}
          <div className="aspect-video bg-black rounded-xl shadow-2xl mb-6">
            <VideoPlayer videoUrl={completedVideo.videoUrl} />
          </div>

          {/* Video Info */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="text-lg font-semibold text-white mb-1">{completedVideo.title}</h3>
              <div className="flex items-center gap-3 text-sm text-gray-400">
                <span>{completedVideo.videoMode || 'custom'}</span>
                <span>•</span>
                <span>{formatFileSize(completedVideo.fileSize)}</span>
                <span>•</span>
                <span>{Math.round(completedVideo.durationSeconds)}s</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={handleDownload}
              className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-green-500 to-emerald-500 text-white font-semibold rounded-xl hover:from-green-600 hover:to-emerald-600 transition-all shadow-lg hover:shadow-xl"
            >
              <Download className="w-5 h-5" />
              Download Video
            </button>
            <button
              onClick={handleCreateNew}
              className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-slate-700 text-white font-semibold rounded-xl hover:bg-slate-600 transition-all"
            >
              <Plus className="w-5 h-5" />
              Create New Video
            </button>
          </div>

          <div className="mt-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
            <p className="text-sm text-green-300 text-center">
              💡 Your video is also saved in the <strong>Library</strong> tab for future access
            </p>
          </div>
        </div>
      )}

      {/* Hide form when video is complete */}
      {!completedVideo && (
        <>
      {/* Voice Settings */}
      <div className="mb-8 bg-gradient-to-br from-purple-900/30 to-indigo-900/30 backdrop-blur-sm border border-purple-500/30 rounded-xl p-6 shadow-xl">
        <div className="flex items-center gap-3 mb-6">
          <Mic className="w-6 h-6 text-purple-400" />
          <h2 className="text-xl font-semibold text-white">Voice Settings</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* TTS Provider Selector */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-gray-300">
              TTS Provider
            </label>
            <select
              value={ttsProvider}
              onChange={(e) => handleProviderChange(e.target.value)}
              disabled={generating}
              className="px-4 py-3 bg-slate-800/50 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {TTS_PROVIDERS.map((provider) => (
                <option key={provider.value} value={provider.value}>
                  {provider.label}
                </option>
              ))}
            </select>
            {TTS_PROVIDERS.find((p) => p.value === ttsProvider)?.badge && (
              <p className="text-xs text-gray-400">
                ✨ {TTS_PROVIDERS.find((p) => p.value === ttsProvider).badge}
              </p>
            )}
          </div>

          {/* Voice Model Selector */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-gray-300">
              Voice Model
            </label>
            <select
              value={voiceModel}
              onChange={(e) => setVoiceModel(e.target.value)}
              disabled={generating}
              className="px-4 py-3 bg-slate-800/50 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {ttsProvider === 'edge-tts'
                ? EDGE_VOICE_OPTIONS.map((voice) => (
                    <option key={voice.value} value={voice.value}>
                      {voice.label}
                    </option>
                  ))
                : FISH_VOICE_OPTIONS.map((voice) => (
                    <option key={voice.value} value={voice.value}>
                      {voice.label}
                    </option>
                  ))}
            </select>
            {ttsProvider === 'edge-tts' && EDGE_VOICE_OPTIONS.find((v) => v.value === voiceModel)?.badge && (
              <p className="text-xs text-gray-400">
                ⭐ {EDGE_VOICE_OPTIONS.find((v) => v.value === voiceModel).badge}
              </p>
            )}
            {ttsProvider === 'fish-audio' && (
              <p className="text-xs text-gray-400">
                🐟 Free model with AI voice cloning
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Scenes List */}
      <div className="space-y-6 mb-6">
        {scenes.map((scene, index) => (
          <div
            key={scene.id}
            className="bg-gradient-to-br from-slate-900/90 to-slate-800/90 backdrop-blur-sm border border-white/10 rounded-xl p-6 shadow-xl"
          >
            {/* Scene Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-500/20 flex items-center justify-center">
                  <span className="text-amber-400 font-bold">{index + 1}</span>
                </div>
                <h3 className="text-lg font-semibold text-white">Scene {index + 1}</h3>
              </div>
              {scenes.length > 1 && (
                <button
                  onClick={() => removeScene(scene.id)}
                  className="text-red-400 hover:text-red-300 transition-colors"
                  disabled={generating}
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Text Input */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Narration Text
              </label>
              <textarea
                value={scene.text}
                onChange={(e) => updateSceneText(scene.id, e.target.value)}
                placeholder="Enter the narration text for this scene... (minimum 5 characters)"
                className="w-full px-4 py-3 bg-slate-800/50 border border-white/10 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-none"
                rows={3}
                disabled={generating}
              />
              <div className="flex justify-between mt-1 text-xs text-gray-500">
                <span>{scene.text.length} characters</span>
                <span>{scene.text.length < 5 ? 'Minimum 5 characters' : scene.text.length > 2000 ? 'Maximum 2000 characters' : 'Good ✓'}</span>
              </div>
            </div>

            {/* File Upload */}
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Visual (Image or Video)
              </label>
              
              {!scene.file ? (
                <div>
                  {/* File input */}
                  <label className="block">
                    <input
                      type="file"
                      accept="image/*,video/*"
                      onChange={(e) => handleFileUpload(scene.id, e.target.files[0])}
                      className="hidden"
                      disabled={generating || scene.uploading}
                    />
                    <div 
                      className={`
                        border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all
                        ${dragOverId === scene.id
                          ? 'border-green-500 bg-green-500/20 ring-2 ring-green-500/50 scale-[1.02]'
                          : focusedUploadId === scene.id 
                            ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/30' 
                            : 'border-white/20 hover:border-amber-500/50 hover:bg-slate-800/30'
                        }
                      `}
                      onPaste={(e) => handlePaste(scene.id, e)}
                      onDrop={(e) => handleDrop(scene.id, e)}
                      onDragOver={(e) => handleDragOver(scene.id, e)}
                      onDragLeave={handleDragLeave}
                      onFocus={() => setFocusedUploadId(scene.id)}
                      onBlur={() => setFocusedUploadId(null)}
                      tabIndex={0}
                      role="button"
                      aria-label="Upload or paste image"
                    >
                      {scene.uploading ? (
                        <div className="flex flex-col items-center gap-2">
                          <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
                          <span className="text-gray-400">Uploading...</span>
                        </div>
                      ) : dragOverId === scene.id ? (
                        <div className="flex flex-col items-center gap-2">
                          <Upload className="w-12 h-12 text-green-400 mx-auto animate-bounce" />
                          <p className="text-green-400 font-semibold">Drop your file here!</p>
                        </div>
                      ) : (
                        <>
                          <Upload className="w-12 h-12 text-gray-500 mx-auto mb-3" />
                          <p className="text-gray-400 mb-1">Click, drag, or paste to upload</p>
                          <p className="text-xs text-gray-600 mb-3">
                            Supports: JPG, PNG, GIF, WEBP, MP4, MOV, AVI, MKV, WEBM (max 500MB)
                          </p>
                          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                            <span className="text-amber-400 text-xs font-medium">
                              💡 Screenshot? Click here and press Ctrl+V
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </label>
                </div>
              ) : (
                <div className="flex items-center gap-4 bg-slate-800/50 border border-white/10 rounded-lg p-4">
                  <div className="flex-shrink-0">
                    {scene.fileType === 'image' ? (
                      <ImageIcon className="w-10 h-10 text-green-400" />
                    ) : (
                      <Play className="w-10 h-10 text-blue-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-medium truncate">{scene.file.name}</p>
                    <p className="text-sm text-gray-500">
                      {scene.fileType} • {formatFileSize(scene.file.size)}
                    </p>
                  </div>
                  <button
                    onClick={() => setScenes(scenes.map(s => s.id === scene.id ? { ...s, file: null, fileType: null, trimStart: 0, trimEnd: null } : s))}
                    className="text-red-400 hover:text-red-300 transition-colors"
                    disabled={generating}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              )}

              {/* Visual Video Editor - Only show for videos */}
              {scene.file && scene.fileType === 'video' && (
                <div className="mt-4 p-4 bg-slate-900/50 border border-purple-500/30 rounded-lg space-y-4">
                  <div className="flex items-center gap-2 mb-3">
                    <Video className="w-4 h-4 text-purple-400" />
                    <h4 className="text-sm font-semibold text-purple-400">Visual Video Editor</h4>
                  </div>

                  {/* VideoEditor Component with Timeline */}
                  <VideoEditor
                    videoFile={scene.file}
                    scene={scene}
                    onUpdate={(updates) => {
                      setScenes(scenes.map(s => 
                        s.id === scene.id ? { ...s, ...updates } : s
                      ));
                    }}
                    disabled={generating}
                  />

                  {/* Speed Control (remains numeric for precision) */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-medium text-gray-300">
                        Playback Speed
                      </label>
                      <span className="text-xs font-mono text-purple-400 bg-purple-500/10 px-2 py-1 rounded">
                        {scene.speed}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.5"
                      max="2"
                      step="0.1"
                      value={scene.speed}
                      onChange={(e) => updateSceneSpeed(scene.id, e.target.value)}
                      disabled={generating}
                      className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
                    />
                    <div className="flex justify-between text-xs text-gray-500 mt-1">
                      <span>0.5x (Slow)</span>
                      <span>1.0x</span>
                      <span>2.0x (Fast)</span>
                    </div>
                  </div>

                  <div className="text-xs text-gray-500 flex items-start gap-2 pt-2 border-t border-white/5">
                    <span className="text-purple-400 flex-shrink-0">💡</span>
                    <div>
                      <strong className="text-gray-400">Tips:</strong>
                      <ul className="mt-1 space-y-1 list-disc list-inside">
                        <li>Drag green/red handles on timeline to trim video</li>
                        <li>Click timeline to seek/preview any moment</li>
                        <li>Use play/pause controls to watch while editing</li>
                        <li>Speed slider adjusts playback speed (0.5x-2x)</li>
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add Scene Button */}
      {!generating && (
        <button
          onClick={addScene}
          className="w-full mb-8 py-4 bg-slate-800/50 border-2 border-dashed border-white/20 rounded-xl text-gray-400 hover:border-amber-500/50 hover:text-amber-400 hover:bg-slate-800/30 transition-all flex items-center justify-center gap-2 font-medium"
        >
          <Plus className="w-5 h-5" />
          Add Scene
        </button>
      )}

      {/* Progress Display */}
      {progress && (
        <div className="mb-6 bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 rounded-xl p-6">
          <div className="flex items-center gap-3 mb-3">
            <Loader2 className="w-5 h-5 text-amber-500 animate-spin" />
            <span className="text-amber-400 font-medium">{progress.message}</span>
          </div>
          <div className="w-full bg-slate-800/50 rounded-full h-2">
            <div
              className="bg-gradient-to-r from-amber-500 to-orange-500 h-2 rounded-full transition-all duration-500"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <p className="text-sm text-gray-500 mt-2">{progress.percent}% complete</p>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="mb-6 bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-red-400 font-medium">Generation Failed</p>
            <p className="text-sm text-red-300/80 mt-1">{error}</p>
          </div>
        </div>
      )}

      {/* Generate Button */}
      <button
        onClick={handleGenerate}
        disabled={generating}
        className={`
          w-full py-4 rounded-xl font-semibold text-lg transition-all
          ${generating
            ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
            : 'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:from-amber-600 hover:to-orange-600 shadow-lg hover:shadow-xl transform hover:scale-[1.02]'
          }
        `}
      >
        {generating ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            Generating Video...
          </span>
        ) : (
          <span className="flex items-center justify-center gap-2">
            <Film className="w-5 h-5" />
            Generate Video ({scenes.length} scene{scenes.length !== 1 ? 's' : ''})
          </span>
        )}
      </button>

      {/* Tips */}
      {!generating && (
        <div className="mt-8 bg-blue-500/10 border border-blue-500/30 rounded-xl p-6">
          <h3 className="text-blue-400 font-semibold mb-3 flex items-center gap-2">
            <Check className="w-5 h-5" />
            Tips for Best Results
          </h3>
          <ul className="space-y-2 text-sm text-gray-400">
            <li>• <strong className="text-gray-300">Paste screenshots:</strong> Click upload area and press Ctrl+V (Cmd+V on Mac)</li>
            <li>• <strong className="text-gray-300">Drag & drop:</strong> Drag images/videos directly onto the upload area</li>
            <li>• Keep narration text concise and clear (5-500 characters per scene)</li>
            <li>• Use high-quality images (at least 1920x1080 for best results)</li>
            <li>• Videos will automatically loop if shorter than narration duration</li>
            <li>• Scenes are rendered in the order you add them</li>
            <li>• Perfect for tutorials, product demos, educational content, and more!</li>
          </ul>
        </div>
      )}
        </>
      )}
    </div>
  );
}
