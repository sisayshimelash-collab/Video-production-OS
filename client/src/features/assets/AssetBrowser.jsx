import { useState, useEffect } from 'react';
import api from '../../lib/api';

export function AssetBrowser() {
  const [assets, setAssets] = useState([]);
  const [entityCaches, setEntityCaches] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [viewMode, setViewMode] = useState('files'); // files | entities
  const [formatFilter, setFormatFilter] = useState('all'); // all | image | video
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [selectedAssets, setSelectedAssets] = useState(new Set());
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    loadAssets();
  }, [page, viewMode, formatFilter]);

  async function loadAssets() {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        type: viewMode === 'files' ? 'file' : viewMode === 'entities' ? 'entity' : 'all',
        format: formatFilter,
        page: page.toString(),
        limit: '20',
      });
      
      const response = await api.get(`/assets?${params}`);
      setAssets(response.data.files);
      setEntityCaches(response.data.entityCaches);
      setStats(response.data.stats);
      setTotalPages(response.data.pagination.totalPages);
      setError(null);
      // Clear selections when loading new data
      setSelectedAssets(new Set());
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(jobId, filename) {
    if (!confirm(`Delete ${filename}? This cannot be undone.`)) {
      return;
    }

    try {
      setDeleting(`${jobId}/${filename}`);
      await api.delete(`/assets/${jobId}/${filename}`);
      await loadAssets();
    } catch (err) {
      alert('Failed to delete: ' + (err.response?.data?.error || err.message));
    } finally {
      setDeleting(null);
    }
  }

  async function handleClearAll() {
    if (!confirm('Clear ALL cached assets? This will delete all images and videos from cache. This cannot be undone.')) {
      return;
    }
    
    if (!confirm('Are you ABSOLUTELY sure? This will permanently delete all cached assets.')) {
      return;
    }

    try {
      setLoading(true);
      const response = await api.delete('/assets/clear/all');
      alert(`Cleared ${response.data.deletedCount} assets (${formatFileSize(response.data.totalSize)})`);
      await loadAssets();
    } catch (err) {
      alert('Failed to clear assets: ' + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  }

  function toggleSelectAsset(assetId) {
    const newSelected = new Set(selectedAssets);
    if (newSelected.has(assetId)) {
      newSelected.delete(assetId);
    } else {
      newSelected.add(assetId);
    }
    setSelectedAssets(newSelected);
  }

  function toggleSelectAll() {
    if (selectedAssets.size === assets.length) {
      // Deselect all
      setSelectedAssets(new Set());
    } else {
      // Select all on current page
      setSelectedAssets(new Set(assets.map(a => a.id)));
    }
  }

  async function handleDeleteSelected() {
    if (selectedAssets.size === 0) {
      alert('No assets selected');
      return;
    }

    if (!confirm(`Delete ${selectedAssets.size} selected asset${selectedAssets.size > 1 ? 's' : ''}? This cannot be undone.`)) {
      return;
    }

    try {
      setIsDeleting(true);
      let successCount = 0;
      let failCount = 0;

      // Delete each selected asset
      for (const assetId of selectedAssets) {
        const [jobId, filename] = assetId.split('/');
        try {
          await api.delete(`/assets/${jobId}/${filename}`);
          successCount++;
        } catch (err) {
          failCount++;
          console.error(`Failed to delete ${filename}:`, err);
        }
      }

      // Show result
      if (failCount > 0) {
        alert(`Deleted ${successCount} assets. ${failCount} failed.`);
      } else {
        alert(`Successfully deleted ${successCount} asset${successCount > 1 ? 's' : ''}`);
      }

      // Reload assets
      await loadAssets();
    } catch (err) {
      alert('Failed to delete assets: ' + (err.response?.data?.error || err.message));
    } finally {
      setIsDeleting(false);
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
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function getDaysUntilExpiry(expiresAt) {
    const now = new Date();
    const expiry = new Date(expiresAt);
    const diffMs = expiry - now;
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    return diffDays;
  }

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-zinc-400">Loading assets...</div>
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-red-600">Error: {error}</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stats Bar */}
      {stats && (
        <div className="bg-white border border-zinc-100 rounded-xl p-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div>
              <div className="text-xs text-zinc-400">Total Assets</div>
              <div className="text-lg font-semibold text-zinc-900">{stats.totalFileAssets}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">Images</div>
              <div className="text-lg font-semibold text-blue-600">{stats.images}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">Videos</div>
              <div className="text-lg font-semibold text-purple-600">{stats.videos}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">Total Size</div>
              <div className="text-lg font-semibold text-zinc-900">{formatFileSize(stats.totalSize)}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">Entity Mappings</div>
              <div className="text-lg font-semibold text-green-600">
                {stats.totalEntityCaches}
                {stats.expiredCaches > 0 && (
                  <span className="text-xs text-orange-500 ml-1">
                    ({stats.expiredCaches} expired)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {/* View Mode Tabs */}
          <div className="flex items-center gap-1 bg-zinc-50 rounded-lg p-1">
            <button
              onClick={() => { setViewMode('files'); setPage(1); }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                viewMode === 'files'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Files ({stats?.totalFileAssets || 0})
            </button>
            <button
              onClick={() => { setViewMode('entities'); setPage(1); }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                viewMode === 'entities'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Entity Cache ({stats?.totalEntityCaches || 0})
            </button>
          </div>

          {/* Format Filter */}
          {viewMode === 'files' && (
            <select
              value={formatFilter}
              onChange={(e) => { setFormatFilter(e.target.value); setPage(1); }}
              className="text-xs border border-zinc-200 rounded-lg px-3 py-1.5 bg-white text-zinc-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Formats</option>
              <option value="image">Images Only</option>
              <option value="video">Videos Only</option>
            </select>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {/* Selection Actions - Only show in files view */}
          {viewMode === 'files' && assets.length > 0 && (
            <>
              <button
                onClick={toggleSelectAll}
                className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
              >
                {selectedAssets.size === assets.length ? 'Deselect All' : 'Select All'}
              </button>
              
              {selectedAssets.size > 0 && (
                <button
                  onClick={handleDeleteSelected}
                  disabled={isDeleting}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isDeleting ? 'Deleting...' : `Delete Selected (${selectedAssets.size})`}
                </button>
              )}
            </>
          )}
          
          {/* Clear All Button */}
          {stats && stats.totalFileAssets > 0 && (
            <button
              onClick={handleClearAll}
              className="px-3 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
            >
              Clear All Cache
            </button>
          )}
        </div>
      </div>

      {/* Files View */}
      {viewMode === 'files' && (
        <>
          {assets.length === 0 ? (
            <div className="flex items-center justify-center py-20">
              <div className="text-center space-y-2">
                <div className="text-sm text-zinc-400">No cached assets</div>
                <div className="text-xs text-zinc-300">Assets will appear here after creating videos</div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {assets.map((asset) => {
                const isSelected = selectedAssets.has(asset.id);
                return (
                  <div
                    key={asset.id}
                    className={`bg-white border rounded-xl overflow-hidden hover:shadow-md transition-all ${
                      isSelected ? 'border-blue-500 ring-2 ring-blue-200' : 'border-zinc-100'
                    }`}
                  >
                    {/* Selection Checkbox */}
                    <div className="absolute top-2 left-2 z-10">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectAsset(asset.id)}
                        className="w-5 h-5 rounded border-2 border-white shadow-lg cursor-pointer accent-blue-600"
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>

                    {/* Thumbnail/Preview */}
                    <div 
                      className="aspect-video bg-zinc-50 flex items-center justify-center cursor-pointer overflow-hidden relative"
                      onClick={() => setSelectedAsset(asset)}
                    >
                    {asset.type === 'image' ? (
                      <img
                        src={`http://localhost:3001${asset.thumbnailUrl}`}
                        alt={asset.filename}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="text-center">
                        <svg className="w-12 h-12 mx-auto text-purple-400" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M2 6a2 2 0 012-2h6a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6zM14.553 7.106A1 1 0 0014 8v4a1 1 0 00.553.894l2 1A1 1 0 0018 13V7a1 1 0 00-1.447-.894l-2 1z" />
                        </svg>
                        <div className="text-xs text-zinc-400 mt-2">Video</div>
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="p-3 space-y-2">
                    <div>
                      <div className="text-xs font-medium text-zinc-900 truncate" title={asset.filename}>
                        {asset.filename}
                      </div>
                      <div className="text-xs text-zinc-400 truncate" title={asset.jobTitle}>
                        {asset.jobTitle}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span className="px-1.5 py-0.5 bg-zinc-50 rounded">
                        {asset.format.toUpperCase()}
                      </span>
                      <span>{formatFileSize(asset.size)}</span>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setSelectedAsset(asset)}
                        className="flex-1 px-2 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded transition-colors"
                      >
                        Preview
                      </button>
                      <a
                        href={`http://localhost:3001${asset.downloadUrl}`}
                        download
                        className="flex-1 px-2 py-1.5 text-xs font-medium text-green-600 hover:bg-green-50 rounded transition-colors text-center"
                      >
                        Download
                      </a>
                      <button
                        onClick={() => handleDelete(asset.jobId, asset.filename)}
                        disabled={deleting === asset.id}
                        className="px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-50"
                      >
                        {deleting === asset.id ? '...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                </div>
              );
              })}
            </div>
          )}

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
        </>
      )}

      {/* Entity Cache View */}
      {viewMode === 'entities' && (
        <>
          {entityCaches.length === 0 ? (
            <div className="flex items-center justify-center py-20">
              <div className="text-center space-y-2">
                <div className="text-sm text-zinc-400">No entity mappings cached</div>
                <div className="text-xs text-zinc-300">Entity→image mappings will appear here</div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {entityCaches.map((entity) => {
                const daysLeft = getDaysUntilExpiry(entity.expiresAt);
                const isExpired = entity.isExpired;
                
                return (
                  <div
                    key={entity.id}
                    className={`bg-white border rounded-xl p-4 ${
                      isExpired ? 'border-orange-200 bg-orange-50' : 'border-zinc-100'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      {/* Thumbnail */}
                      <div className="w-24 h-24 flex-shrink-0 bg-zinc-50 rounded-lg overflow-hidden">
                        <img
                          src={entity.url}
                          alt={entity.entityName}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0 space-y-2">
                        <div>
                          <h3 className="text-sm font-medium text-zinc-900">{entity.entityName}</h3>
                          <div className="text-xs text-zinc-400 mt-1">
                            {entity.provider} • {entity.width}×{entity.height}
                          </div>
                        </div>

                        {/* Attribution */}
                        <div className="text-xs text-zinc-600 bg-zinc-50 rounded p-2">
                          <div className="font-medium text-zinc-700 mb-1">Attribution:</div>
                          {entity.attribution}
                        </div>

                        {/* Cache Info */}
                        <div className="flex items-center gap-3 text-xs">
                          <span className={`px-2 py-1 rounded ${
                            isExpired 
                              ? 'bg-orange-100 text-orange-700'
                              : daysLeft <= 2
                              ? 'bg-yellow-100 text-yellow-700'
                              : 'bg-green-100 text-green-700'
                          }`}>
                            {isExpired ? 'Expired' : `${daysLeft} days left`}
                          </span>
                          <span className="text-zinc-400">
                            Cached: {formatDate(entity.cachedAt)}
                          </span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-col gap-2">
                        <a
                          href={entity.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition-colors text-center whitespace-nowrap"
                        >
                          View Source
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Preview Modal */}
      {selectedAsset && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedAsset(null)}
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
                    {selectedAsset.filename}
                  </h2>
                  <div className="text-sm text-zinc-400 mt-1">
                    {selectedAsset.jobTitle} • {formatFileSize(selectedAsset.size)}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedAsset(null)}
                  className="text-zinc-400 hover:text-zinc-600"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Preview */}
              <div className="bg-zinc-50 rounded-lg overflow-hidden">
                {selectedAsset.type === 'image' ? (
                  <img
                    src={`http://localhost:3001${selectedAsset.previewUrl}`}
                    alt={selectedAsset.filename}
                    className="w-full h-auto"
                  />
                ) : (
                  <video
                    controls
                    autoPlay
                    className="w-full h-auto"
                    src={`http://localhost:3001${selectedAsset.previewUrl}`}
                  >
                    Your browser does not support the video tag.
                  </video>
                )}
              </div>

              {/* Metadata */}
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-zinc-400">Type</div>
                  <div className="font-medium text-zinc-900">{selectedAsset.type}</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-400">Format</div>
                  <div className="font-medium text-zinc-900">{selectedAsset.format.toUpperCase()}</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-400">Size</div>
                  <div className="font-medium text-zinc-900">{formatFileSize(selectedAsset.size)}</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-400">Created</div>
                  <div className="font-medium text-zinc-900">{formatDate(selectedAsset.createdAt)}</div>
                </div>
                {selectedAsset.sceneIndex !== null && (
                  <div>
                    <div className="text-xs text-zinc-400">Scene</div>
                    <div className="font-medium text-zinc-900">Scene {selectedAsset.sceneIndex}</div>
                  </div>
                )}
                <div>
                  <div className="text-xs text-zinc-400">Video Mode</div>
                  <div className="font-medium text-zinc-900">{selectedAsset.jobVideoMode}</div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <a
                  href={`http://localhost:3001${selectedAsset.downloadUrl}`}
                  download
                  className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg text-center transition-colors"
                >
                  Download
                </a>
                <button
                  onClick={() => {
                    setSelectedAsset(null);
                    handleDelete(selectedAsset.jobId, selectedAsset.filename);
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
