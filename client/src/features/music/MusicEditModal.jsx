import { useState } from 'react';
import { updateMusic } from '../../lib/api';

export default function MusicEditModal({ music, onClose, onSuccess }) {
  const [formData, setFormData] = useState({
    name: music.name,
    mood: music.mood,
    energyLevel: music.energyLevel,
    tempoBpm: music.tempoBpm || '',
    genre: music.genre,
    isLoopFriendly: music.isLoopFriendly,
    tags: Array.isArray(music.tags) ? music.tags.join(', ') : '',
    licenseType: music.licenseType,
    attribution: music.attribution || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);

    try {
      const data = await updateMusic(music.id, {
        ...formData,
        tempoBpm: formData.tempoBpm ? parseInt(formData.tempoBpm) : null,
      });

      if (data.success) {
        onSuccess();
      } else {
        alert(data.error || 'Update failed');
      }
    } catch (err) {
      console.error('Update error:', err);
      alert('Failed to update music');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b sticky top-0 bg-white">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">Edit Music</h2>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700"
              disabled={saving}
            >
              ✕
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* File Info (Read-only) */}
          <div className="bg-gray-50 rounded-lg p-4">
            <div className="text-sm text-gray-600">File</div>
            <div className="font-medium text-gray-900">{music.filePath}</div>
            <div className="text-sm text-gray-600 mt-1">
              Duration: {Math.floor(music.durationSeconds / 60)}:{Math.floor(music.durationSeconds % 60).toString().padStart(2, '0')}
            </div>
          </div>

          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Track Name
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg"
              required
            />
          </div>

          {/* Mood & Genre */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Mood
              </label>
              <select
                value={formData.mood}
                onChange={(e) => setFormData({ ...formData, mood: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg"
              >
                <option value="epic">Epic</option>
                <option value="calm">Calm</option>
                <option value="tense">Tense</option>
                <option value="inspiring">Inspiring</option>
                <option value="energetic">Energetic</option>
                <option value="mysterious">Mysterious</option>
                <option value="uplifting">Uplifting</option>
                <option value="dark">Dark</option>
                <option value="neutral">Neutral</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Genre
              </label>
              <select
                value={formData.genre}
                onChange={(e) => setFormData({ ...formData, genre: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg"
              >
                <option value="cinematic">Cinematic</option>
                <option value="ambient">Ambient</option>
                <option value="corporate">Corporate</option>
                <option value="electronic">Electronic</option>
                <option value="orchestral">Orchestral</option>
              </select>
            </div>
          </div>

          {/* Energy & Tempo */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Energy Level
              </label>
              <select
                value={formData.energyLevel}
                onChange={(e) => setFormData({ ...formData, energyLevel: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="very_high">Very High</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Tempo (BPM) <span className="text-gray-500 font-normal">- optional</span>
              </label>
              <input
                type="number"
                value={formData.tempoBpm}
                onChange={(e) => setFormData({ ...formData, tempoBpm: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg"
                placeholder="120"
                min="30"
                max="300"
              />
            </div>
          </div>

          {/* Loop Friendly */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="loopFriendlyEdit"
              checked={formData.isLoopFriendly}
              onChange={(e) => setFormData({ ...formData, isLoopFriendly: e.target.checked })}
              className="w-4 h-4 text-purple-600 rounded"
            />
            <label htmlFor="loopFriendlyEdit" className="text-sm text-gray-700">
              Loop-friendly (can seamlessly loop)
            </label>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Tags <span className="text-gray-500 font-normal">- comma separated</span>
            </label>
            <input
              type="text"
              value={formData.tags}
              onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg"
              placeholder="dramatic, building, heroic"
            />
          </div>

          {/* License */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              License Type
            </label>
            <select
              value={formData.licenseType}
              onChange={(e) => setFormData({ ...formData, licenseType: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg"
            >
              <option value="royalty-free">Royalty-Free</option>
              <option value="creative-commons">Creative Commons</option>
              <option value="custom">Custom License</option>
            </select>
          </div>

          {/* Attribution */}
          {formData.licenseType !== 'royalty-free' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Attribution <span className="text-gray-500 font-normal">- if required</span>
              </label>
              <textarea
                value={formData.attribution}
                onChange={(e) => setFormData({ ...formData, attribution: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg"
                rows="2"
                placeholder="Music by Artist Name - example.com"
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50"
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50"
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
