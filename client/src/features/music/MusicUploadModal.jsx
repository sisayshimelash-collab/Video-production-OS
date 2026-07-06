import { useState } from 'react';
import { uploadMusic } from '../../lib/api';

export default function MusicUploadModal({ onClose, onSuccess }) {
  const [formData, setFormData] = useState({
    name: '',
    mood: 'cinematic',
    energyLevel: 'medium',
    tempoBpm: '',
    genre: 'cinematic',
    isLoopFriendly: false,
    tags: '',
    licenseType: 'royalty-free',
    attribution: '',
  });
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      alert('Please select a music file');
      return;
    }

    setUploading(true);

    try {
      const formDataToSend = new FormData();
      formDataToSend.append('file', file);
      formDataToSend.append('name', formData.name || file.name);
      formDataToSend.append('mood', formData.mood);
      formDataToSend.append('energyLevel', formData.energyLevel);
      if (formData.tempoBpm) formDataToSend.append('tempoBpm', formData.tempoBpm);
      formDataToSend.append('genre', formData.genre);
      formDataToSend.append('isLoopFriendly', formData.isLoopFriendly);
      formDataToSend.append('tags', formData.tags);
      formDataToSend.append('licenseType', formData.licenseType);
      if (formData.attribution) formDataToSend.append('attribution', formData.attribution);

      const data = await uploadMusic(formDataToSend);

      if (data.success) {
        onSuccess();
      } else {
        alert(data.error || 'Upload failed');
      }
    } catch (err) {
      console.error('Upload error:', err);
      alert('Failed to upload music');
    } finally {
      setUploading(false);
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.type.startsWith('audio/')) {
        setFile(droppedFile);
        if (!formData.name) {
          setFormData({ ...formData, name: droppedFile.name.replace(/\.[^/.]+$/, '') });
        }
      } else {
        alert('Please upload an audio file');
      }
    }
  };

  const handleFileInput = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      if (!formData.name) {
        setFormData({ ...formData, name: selectedFile.name.replace(/\.[^/.]+$/, '') });
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b sticky top-0 bg-white">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">Upload Music</h2>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700"
              disabled={uploading}
            >
              ✕
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* File Upload Area */}
          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
              dragActive
                ? 'border-purple-500 bg-purple-50'
                : file
                ? 'border-green-500 bg-green-50'
                : 'border-gray-300 hover:border-purple-400'
            }`}
          >
            {file ? (
              <div>
                <div className="text-4xl mb-2">🎵</div>
                <div className="font-medium text-gray-900">{file.name}</div>
                <div className="text-sm text-gray-600 mt-1">
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </div>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  className="mt-2 text-sm text-purple-600 hover:text-purple-700"
                >
                  Choose different file
                </button>
              </div>
            ) : (
              <div>
                <div className="text-4xl mb-2">📁</div>
                <div className="text-gray-900 font-medium mb-1">
                  Drop audio file here or click to browse
                </div>
                <div className="text-sm text-gray-600 mb-3">
                  Supports .mp3, .wav, .ogg, .m4a, .aac (max 50MB)
                </div>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleFileInput}
                  className="hidden"
                  id="fileInput"
                />
                <label
                  htmlFor="fileInput"
                  className="inline-block px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 cursor-pointer"
                >
                  Select File
                </label>
              </div>
            )}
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
              placeholder="Epic Cinematic Journey"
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
              id="loopFriendly"
              checked={formData.isLoopFriendly}
              onChange={(e) => setFormData({ ...formData, isLoopFriendly: e.target.checked })}
              className="w-4 h-4 text-purple-600 rounded"
            />
            <label htmlFor="loopFriendly" className="text-sm text-gray-700">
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
              disabled={uploading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50"
              disabled={uploading || !file}
            >
              {uploading ? 'Uploading...' : 'Upload Music'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
