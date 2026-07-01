import React from 'react'

/**
 * ResourceUsageVisualization — displays resource distribution for completed video jobs.
 * 
 * Shows:
 * 1. Provider distribution bar chart (Wikimedia %, Stock %, etc.)
 * 2. Scene-by-scene breakdown with provider and entity details
 * 3. Entity detection summary with confidence scores
 * 4. Error indicators for failed scenes and black backgrounds
 * 
 * Requirements: Task 3 frontend visualization
 */
export function ResourceUsageVisualization({ job }) {
  if (!job || !job.resourceUsageSummary) {
    return null
  }

  const summary = job.resourceUsageSummary
  const { totalScenes, wikimediaScenes, stockScenes, blackBackgroundScenes, failedScenes, sceneDetails } = summary

  // Provider colors for consistency
  const PROVIDER_COLORS = {
    wikimedia: '#b8860b',     // gold
    pexels: '#3b82f6',        // blue
    pixabay: '#ec4899',       // magenta
    unsplash: '#9ca3af',      // gray
    primitive: '#ef4444',     // red
  }

  const getProviderColor = (provider) => PROVIDER_COLORS[provider?.toLowerCase()] || '#9ca3af'

  // Collect all unique entities across scenes
  const allEntities = new Set()
  sceneDetails.forEach(scene => {
    scene.entities?.forEach(entity => allEntities.add(entity))
  })

  return (
    <div className="space-y-6 p-4 bg-gradient-to-br from-zinc-50 to-zinc-100 rounded-lg border border-zinc-200 mt-4">
      
      {/* HEADER */}
      <div className="border-b border-zinc-300 pb-3">
        <h3 className="text-sm font-semibold text-zinc-800 flex items-center gap-2">
          <span>📊</span> Resource Distribution
        </h3>
        <p className="text-xs text-zinc-500 mt-1">Provider usage across {totalScenes} scenes</p>
      </div>

      {/* PROVIDER DISTRIBUTION BAR CHART */}
      <div className="space-y-3">
        {/* Wikimedia */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-zinc-700 flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded" style={{ backgroundColor: PROVIDER_COLORS.wikimedia }}></span>
              Wikimedia Commons
            </label>
            <span className="text-xs font-semibold text-zinc-800">
              {wikimediaScenes.percentage}% ({wikimediaScenes.count})
            </span>
          </div>
          <div className="h-2 bg-zinc-300 rounded-full overflow-hidden">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${wikimediaScenes.percentage}%`,
                backgroundColor: PROVIDER_COLORS.wikimedia,
              }}
            />
          </div>
        </div>

        {/* Stock Providers Breakdown */}
        {stockScenes.count > 0 && (
          <>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-700 flex items-center gap-2">
                  <span className="inline-block w-3 h-3 rounded" style={{ backgroundColor: '#999' }}></span>
                  Stock Providers (Total)
                </label>
                <span className="text-xs font-semibold text-zinc-800">
                  {stockScenes.percentage}% ({stockScenes.count})
                </span>
              </div>
              <div className="h-2 bg-zinc-300 rounded-full overflow-hidden">
                <div
                  className="h-full transition-all duration-300 bg-zinc-400"
                  style={{ width: `${stockScenes.percentage}%` }}
                />
              </div>
            </div>

            {/* Stock Provider Breakdown */}
            {Object.keys(stockScenes.breakdown).length > 0 && (
              <div className="ml-6 space-y-2 text-xs">
                {Object.entries(stockScenes.breakdown).map(([provider, count]) => {
                  const percent = ((count / totalScenes) * 100).toFixed(0)
                  return (
                    <div key={provider} className="flex items-center justify-between">
                      <span className="text-zinc-600 flex items-center gap-2">
                        <span
                          className="inline-block w-2 h-2 rounded"
                          style={{ backgroundColor: getProviderColor(provider) }}
                        ></span>
                        {provider.charAt(0).toUpperCase() + provider.slice(1)}
                      </span>
                      <span className="text-zinc-700 font-medium">{percent}% ({count})</span>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}

        {/* Black Background Fallbacks */}
        {blackBackgroundScenes.count > 0 && (
          <div className="space-y-1 p-2 bg-red-50 rounded border border-red-100">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-red-700 flex items-center gap-2">
                <span className="inline-block w-3 h-3 rounded" style={{ backgroundColor: PROVIDER_COLORS.primitive }}></span>
                Black Background (Fallback)
              </label>
              <span className="text-xs font-semibold text-red-800">
                {Math.round((blackBackgroundScenes.count / totalScenes) * 100)}% ({blackBackgroundScenes.count})
              </span>
            </div>
          </div>
        )}

        {/* Failed Scenes */}
        {failedScenes.count > 0 && (
          <div className="space-y-1 p-2 bg-orange-50 rounded border border-orange-100">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-orange-700 flex items-center gap-2">
                ⚠️ Failed (No Asset)
              </label>
              <span className="text-xs font-semibold text-orange-800">
                {Math.round((failedScenes.count / totalScenes) * 100)}% ({failedScenes.count})
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ENTITY DETECTION SUMMARY */}
      {allEntities.size > 0 && (
        <div className="border-t border-zinc-300 pt-3 space-y-2">
          <h4 className="text-xs font-semibold text-zinc-800 flex items-center gap-2">
            <span>🏷️</span> Detected Entities ({allEntities.size})
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {Array.from(allEntities).map(entity => (
              <span
                key={entity}
                className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full border border-blue-200"
              >
                {entity}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* SCENE-BY-SCENE BREAKDOWN */}
      <div className="border-t border-zinc-300 pt-3 space-y-2">
        <h4 className="text-xs font-semibold text-zinc-800 flex items-center gap-2">
          <span>📹</span> Scene Breakdown ({sceneDetails.length} scenes)
        </h4>
        <div className="max-h-64 overflow-y-auto space-y-1">
          {sceneDetails.map((scene, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2 p-2 bg-white rounded border border-zinc-200 text-xs"
            >
              <div className="flex-shrink-0 font-mono font-semibold text-zinc-500 w-6 text-right">
                {scene.index}
              </div>
              <div className="flex-shrink-0 w-4">
                {scene.provider === 'wikimedia' && (
                  <span title="Wikimedia Commons" className="text-base">✓</span>
                )}
                {scene.provider === 'primitive' && scene.fallbackReason === 'all_providers_failed' && (
                  <span title="Failed - Black background" className="text-base">✗</span>
                )}
                {scene.provider && scene.provider !== 'wikimedia' && scene.provider !== 'primitive' && (
                  <span
                    className="inline-block w-3 h-3 rounded"
                    style={{ backgroundColor: getProviderColor(scene.provider) }}
                    title={scene.provider}
                  ></span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-mono text-zinc-600">
                  {scene.provider ? (
                    <>
                      <span className="font-medium">{scene.provider}</span>
                      {scene.entities.length > 0 && (
                        <span className="text-zinc-500 ml-2">
                          — {scene.entities.join(', ')}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-orange-600">unknown</span>
                  )}
                </div>
                {scene.fallbackReason && (
                  <div className="text-xs text-zinc-400 mt-0.5">
                    {scene.fallbackReason === 'wikimedia_search_returned_0_results' && 'No Wikimedia results'}
                    {scene.fallbackReason === 'all_providers_failed' && 'All providers failed'}
                    {scene.fallbackReason === 'no_entities_detected' && 'No entities detected'}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ALERTS AND RECOMMENDATIONS */}
      {(blackBackgroundScenes.count > 0 || failedScenes.count > 0) && (
        <div className="border-t border-zinc-300 pt-3 space-y-2">
          <h4 className="text-xs font-semibold text-zinc-800 flex items-center gap-2">
            ⚠️ Issues Found
          </h4>
          <div className="space-y-2">
            {blackBackgroundScenes.count > 0 && (
              <div className="p-2 bg-red-50 rounded border border-red-100">
                <p className="text-xs text-red-800">
                  <strong>{blackBackgroundScenes.count} scenes</strong> used black background fallback.
                  This occurs when no Wikimedia or stock images were found.
                </p>
              </div>
            )}
            {failedScenes.count > 0 && (
              <div className="p-2 bg-orange-50 rounded border border-orange-100">
                <p className="text-xs text-orange-800">
                  <strong>{failedScenes.count} scenes</strong> failed to get any asset.
                  Check server logs for details.
                </p>
              </div>
            )}
            {allEntities.size === 0 && (
              <div className="p-2 bg-yellow-50 rounded border border-yellow-100">
                <p className="text-xs text-yellow-800">
                  ℹ️ <strong>No entities detected</strong> in any scene.
                  Check server logs for "ENTITY DETECTION:" messages and verify Gemini API key is configured.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
