import { useState, useEffect, useRef } from 'react';
import MusicUploadModal from './MusicUploadModal';
import MusicEditModal from './MusicEditModal';
import api, { fetchMusic, fetchMusicStats, deleteMusic } from '../../lib/api';

export default function MusicLibrary() {
  const [music, setMusic] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [editingMusic, setEditingMusic] = useState(null);
  const [filter, setFilter] = useState({ mood: 'all', genre: 'all', energy: 'all' });
  const [playingTrackId, setPlayingTrackId] = useState(null);
  const audioRef = useRef(null);

  useEffect(() => {
    loadMusic();
    loadStats();
  }, []);

  const loadMusic = async () => {
    try {
      const musicData = await fetchMusic();
      setMusic(musicData || []);
    } catch (err) {
      console.error('Failed to load music:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const statsData = await fetchMusicStats();
      setStats(statsData);
    } catch (err) {
      console.error('Failed to load stats:', err);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this music track? This cannot be undone.')) return;

    try {
      await deleteMusic(id, true);
      await loadMusic();
      await loadStats();
    } catch (err) {
      console.error('Failed to delete music:', err);
      alert('Failed to delete music track');
    }
  };

  const handlePlayPause = async (track) => {
    if (playingTrackId === track.id) {
      // Pause current track
      audioRef.current?.pause();
      setPlayingTrackId(null);
    } else {
      // Play new track
      if (audioRef.current) {
        try {
          // /api/storage needs a sign-in; an <audio> tag cannot send headers, so ask for a short-lived signed link
          const { data } = await api.post('/storage/sign', { path: track.filePath });
          audioRef.current.src = data.url;
          await audioRef.current.play();
          setPlayingTrackId(track.id);
        } catch (err) {
          console.error('Failed to play:', err);
          alert('Failed to play audio file');
        }
      }
    }
  };

  // Stop audio when track ends
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleEnded = () => setPlayingTrackId(null);
    audio.addEventListener('ended', handleEnded);

    return () => audio.removeEventListener('ended', handleEnded);
  }, []);

  const handleUploadSuccess = () => {
    setShowUploadModal(false);
    loadMusic();
    loadStats();
  };

  const handleEditSuccess = () => {
    setEditingMusic(null);
    loadMusic();
  };

  // Filter music
  const filteredMusic = music.filter(track => {
    if (filter.mood !== 'all' && track.mood !== filter.mood) return false;
    if (filter.genre !== 'all' && track.genre !== filter.genre) return false;
    if (filter.energy !== 'all' && track.energyLevel !== filter.energy) return false;
    return true;
  });

  // Extract unique values for filters
  const moods = ['all', ...new Set(music.map(m => m.mood))];
  const genres = ['all', ...new Set(music.map(m => m.genre))];
  const energyLevels = ['all', 'low', 'medium', 'high', 'very_high'];

  const formatDuration = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getMoodColor = (mood) => {
    const colors = {
      epic: 'text-red-600 bg-red-100',
      calm: 'text-blue-600 bg-blue-100',
      tense: 'text-orange-600 bg-orange-100',
      inspiring: 'text-purple-600 bg-purple-100',
      energetic: 'text-pink-600 bg-pink-100',
      mysterious: 'text-indigo-600 bg-indigo-100',
      uplifting: 'text-green-600 bg-green-100',
      dark: 'text-gray-800 bg-gray-200',
    };
    return colors[mood] || 'text-gray-600 bg-gray-100';
  };

  const getEnergyBars = (level) => {
    const levels = { low: 1, medium: 2, high: 3, very_high: 4 };
    const count = levels[level] || 2;
    return (
      <div className="flex gap-1">
        {[...Array(4)].map((_, i) => (
          <div
            key={i}
            className={`w-1 h-4 rounded ${i < count ? 'bg-purple-500' : 'bg-gray-300'}`}
          />
        ))}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Loading music library...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Music Library</h2>
          <p className="text-sm text-gray-600 mt-1">
            Manage background music for your videos
          </p>
        </div>
        <button
          onClick={() => setShowUploadModal(true)}
          className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex items-center gap-2"
        >
          <span>🎵</span>
          Upload Music
        </button>
      </div>

      {/* Statistics */}
      {stats && (
        <div className="grid grid-cols-4 gap-4">
          <div className="bg-white rounded-lg border p-4">
            <div className="text-sm text-gray-600">Total Tracks</div>
            <div className="text-2xl font-bold text-gray-900 mt-1">
              {stats.totals.totalTracks}
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="text-sm text-gray-600">Total Duration</div>
            <div className="text-2xl font-bold text-gray-900 mt-1">
              {Math.floor(stats.totals.totalDurationSeconds / 60)} min
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="text-sm text-gray-600">Avg Duration</div>
            <div className="text-2xl font-bold text-gray-900 mt-1">
              {formatDuration(stats.totals.avgDurationSeconds)}
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="text-sm text-gray-600">Genres</div>
            <div className="text-2xl font-bold text-gray-900 mt-1">
              {stats.byGenre.length}
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-lg border p-4">
        <div className="flex gap-4 items-center">
          <div className="text-sm font-medium text-gray-700">Filter by:</div>
          
          <select
            value={filter.mood}
            onChange={(e) => setFilter({ ...filter, mood: e.target.value })}
            className="px-3 py-1 border rounded text-sm"
          >
            {moods.map(mood => (
              <option key={mood} value={mood}>
                {mood === 'all' ? 'All Moods' : mood.charAt(0).toUpperCase() + mood.slice(1)}
              </option>
            ))}
          </select>

          <select
            value={filter.genre}
            onChange={(e) => setFilter({ ...filter, genre: e.target.value })}
            className="px-3 py-1 border rounded text-sm"
          >
            {genres.map(genre => (
              <option key={genre} value={genre}>
                {genre === 'all' ? 'All Genres' : genre.charAt(0).toUpperCase() + genre.slice(1)}
              </option>
            ))}
          </select>

          <select
            value={filter.energy}
            onChange={(e) => setFilter({ ...filter, energy: e.target.value })}
            className="px-3 py-1 border rounded text-sm"
          >
            {energyLevels.map(level => (
              <option key={level} value={level}>
                {level === 'all' ? 'All Energy Levels' : level.replace('_', ' ').toUpperCase()}
              </option>
            ))}
          </select>

          {(filter.mood !== 'all' || filter.genre !== 'all' || filter.energy !== 'all') && (
            <button
              onClick={() => setFilter({ mood: 'all', genre: 'all', energy: 'all' })}
              className="text-sm text-purple-600 hover:text-purple-700"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Music Grid */}
      {filteredMusic.length === 0 ? (
        <div className="bg-white rounded-lg border p-12 text-center">
          <div className="text-6xl mb-4">🎵</div>
          <div className="text-gray-900 font-medium mb-2">No music tracks found</div>
          <div className="text-sm text-gray-600 mb-4">
            {music.length === 0 
              ? 'Upload your first background music track to get started'
              : 'No tracks match your current filters'}
          </div>
          {music.length === 0 && (
            <button
              onClick={() => setShowUploadModal(true)}
              className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700"
            >
              Upload Music
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMusic.map(track => (
            <div key={track.id} className="bg-white rounded-lg border p-4 hover:shadow-md transition-shadow">
              {/* Header */}
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1 min-w-0">
                  <h3 className="font-medium text-gray-900 truncate">{track.name}</h3>
                  <div className="text-sm text-gray-600 mt-1">{formatDuration(track.durationSeconds)}</div>
                </div>
                <div className="flex gap-2 ml-2">
                  <button
                    onClick={() => handlePlayPause(track)}
                    className={`${playingTrackId === track.id ? 'text-purple-600' : 'text-gray-600'} hover:text-purple-600 transition-colors`}
                    title={playingTrackId === track.id ? 'Pause' : 'Play'}
                  >
                    {playingTrackId === track.id ? '⏸️' : '▶️'}
                  </button>
                  <button
                    onClick={() => setEditingMusic(track)}
                    className="text-gray-600 hover:text-purple-600"
                    title="Edit"
                  >
                    ✏️
                  </button>
                  <button
                    onClick={() => handleDelete(track.id)}
                    className="text-gray-600 hover:text-red-600"
                    title="Delete"
                  >
                    🗑️
                  </button>
                </div>
              </div>

              {/* Metadata */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-1 rounded text-xs font-medium ${getMoodColor(track.mood)}`}>
                    {track.mood}
                  </span>
                  <span className="px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-700">
                    {track.genre}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="text-xs text-gray-600">Energy</div>
                  {getEnergyBars(track.energyLevel)}
                </div>

                {track.tempoBpm && (
                  <div className="text-xs text-gray-600">
                    <span className="font-medium">Tempo:</span> {track.tempoBpm} BPM
                  </div>
                )}

                {track.isLoopFriendly && (
                  <div className="text-xs text-green-600 flex items-center gap-1">
                    <span>🔁</span>
                    Loop-friendly
                  </div>
                )}

                {track.tags && track.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {track.tags.map((tag, i) => (
                      <span key={i} className="px-2 py-0.5 bg-purple-50 text-purple-700 text-xs rounded">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="text-xs text-gray-500 mt-2 pt-2 border-t">
                  {track.licenseType}
                  {track.attribution && (
                    <div className="mt-1 text-xs text-gray-500 italic">{track.attribution}</div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {showUploadModal && (
        <MusicUploadModal
          onClose={() => setShowUploadModal(false)}
          onSuccess={handleUploadSuccess}
        />
      )}

      {/* Edit Modal */}
      {editingMusic && (
        <MusicEditModal
          music={editingMusic}
          onClose={() => setEditingMusic(null)}
          onSuccess={handleEditSuccess}
        />
      )}

      {/* Hidden Audio Player */}
      <audio ref={audioRef} className="hidden" />
    </div>
  );
}
