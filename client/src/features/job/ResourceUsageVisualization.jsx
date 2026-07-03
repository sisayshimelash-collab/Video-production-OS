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
    <div className="space-y-6 p-6 bg-gradient-to-br from-slate-50 via-white to-slate-50 rounded-xl border border-slate-200 shadow-sm mt-4">
      
      {/* HEADER */}
      <div className="border-b border-slate-200 pb-4">
        <h3 className="text-base font-semibold text-slate-800 flex items-center gap-2">
          <span className="text-lg">📊</span> 
          <span>Resource Distribution</span>
        </h3>
        <p className="text-sm text-slate-600 mt-1">Provider usage across {totalScenes} scenes</p>
      </div>

      {/* PROVIDER DISTRIBUTION BAR CHART */}
      <div className="space-y-4">
        {/* Wikimedia - Only show if it was used */}
        {wikimediaScenes.count > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                <span className="inline-block w-4 h-4 rounded-md shadow-sm" style={{ backgroundColor: PROVIDER_COLORS.wikimedia }}></span>
                Wikimedia Commons
              </label>
              <span className="text-sm font-semibold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md">
                {wikimediaScenes.percentage}% <span className="text-slate-500 font-normal">({wikimediaScenes.count})</span>
              </span>
            </div>
            <div className="h-3 bg-slate-200 rounded-full overflow-hidden shadow-inner">
              <div
                className="h-full transition-all duration-500 ease-out"
                style={{
                  width: `${wikimediaScenes.percentage}%`,
                  backgroundColor: PROVIDER_COLORS.wikimedia,
                }}
              />
            </div>
          </div>
        )}

        {/* Stock Providers Breakdown */}
        {stockScenes.count > 0 && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                  <span className="inline-block w-4 h-4 rounded-md shadow-sm bg-slate-400"></span>
                  Stock Providers
                </label>
                <span className="text-sm font-semibold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md">
                  {stockScenes.percentage}% <span className="text-slate-500 font-normal">({stockScenes.count})</span>
                </span>
              </div>
              <div className="h-3 bg-slate-200 rounded-full overflow-hidden shadow-inner">
                <div
                  className="h-full transition-all duration-500 ease-out bg-slate-400"
                  style={{ width: `${stockScenes.percentage}%` }}
                />
              </div>
            </div>

            {/* Stock Provider Breakdown */}
            {Object.keys(stockScenes.breakdown).length > 0 && (
              <div className="ml-8 space-y-2.5 text-sm bg-slate-50 p-3 rounded-lg border border-slate-100">
                {Object.entries(stockScenes.breakdown).map(([provider, count]) => {
                  const percent = ((count / totalScenes) * 100).toFixed(0)
                  return (
                    <div key={provider} className="flex items-center justify-between">
                      <span className="text-slate-700 flex items-center gap-2.5">
                        <span
                          className="inline-block w-3 h-3 rounded-md shadow-sm"
                          style={{ backgroundColor: getProviderColor(provider) }}
                        ></span>
                        <span className="font-medium">{provider.charAt(0).toUpperCase() + provider.slice(1)}</span>
                      </span>
                      <span className="text-slate-700 font-semibold bg-white px-2 py-0.5 rounded-md text-xs">
                        {percent}% <span className="text-slate-500 font-normal">({count})</span>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}

        {/* Black Background Fallbacks */}
        {blackBackgroundScenes.count > 0 && (
          <div className="space-y-2 p-3 bg-red-50 rounded-lg border border-red-200 shadow-sm">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-red-700 flex items-center gap-2">
                <span className="inline-block w-4 h-4 rounded-md shadow-sm" style={{ backgroundColor: PROVIDER_COLORS.primitive }}></span>
                Black Background (Fallback)
              </label>
              <span className="text-sm font-semibold text-red-800 bg-red-100 px-2.5 py-1 rounded-md">
                {Math.round((blackBackgroundScenes.count / totalScenes) * 100)}% <span className="font-normal">({blackBackgroundScenes.count})</span>
              </span>
            </div>
          </div>
        )}

        {/* Failed Scenes */}
        {failedScenes.count > 0 && (
          <div className="space-y-2 p-3 bg-orange-50 rounded-lg border border-orange-200 shadow-sm">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-orange-700 flex items-center gap-2">
                <span className="text-base">⚠️</span> Failed (No Asset)
              </label>
              <span className="text-sm font-semibold text-orange-800 bg-orange-100 px-2.5 py-1 rounded-md">
                {Math.round((failedScenes.count / totalScenes) * 100)}% <span className="font-normal">({failedScenes.count})</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ENTITY DETECTION SUMMARY */}
      {allEntities.size > 0 && (
        <div className="border-t border-slate-200 pt-4 space-y-3">
          <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <span className="text-base">🏷️</span> Detected Entities 
            <span className="text-xs font-normal text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
              {allEntities.size}
            </span>
          </h4>
          <div className="flex flex-wrap gap-2">
            {Array.from(allEntities).map(entity => (
              <span
                key={entity}
                className="px-3 py-1.5 text-sm bg-blue-50 text-blue-700 rounded-lg border border-blue-200 font-medium shadow-sm hover:shadow-md transition-shadow"
              >
                {entity}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* SCENE-BY-SCENE BREAKDOWN */}
      <div className="border-t border-slate-200 pt-4 space-y-3">
        <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
          <span className="text-base">📹</span> Scene Breakdown 
          <span className="text-xs font-normal text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
            {sceneDetails.length} scenes
          </span>
        </h4>
        <div className="max-h-72 overflow-y-auto space-y-2 pr-2">
          {sceneDetails.map((scene, idx) => (
            <div
              key={idx}
              className="flex items-start gap-3 p-3 bg-white rounded-lg border border-slate-200 text-sm shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="flex-shrink-0 font-mono font-bold text-slate-400 w-6 text-center bg-slate-50 rounded px-1">
                {scene.index}
              </div>
              <div className="flex-shrink-0 w-5 flex items-center justify-center">
                {scene.provider === 'wikimedia' && (
                  <span title="Wikimedia Commons" className="text-xl">✓</span>
                )}
                {scene.provider === 'primitive' && scene.fallbackReason === 'all_providers_failed' && (
                  <span title="Failed - Black background" className="text-xl text-red-500">✗</span>
                )}
                {scene.provider && scene.provider !== 'wikimedia' && scene.provider !== 'primitive' && (
                  <span
                    className="inline-block w-4 h-4 rounded-md shadow-sm"
                    style={{ backgroundColor: getProviderColor(scene.provider) }}
                    title={scene.provider}
                  ></span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-slate-700">
                  {scene.provider ? (
                    <>
                      <span className="capitalize">{scene.provider}</span>
                      {scene.entities.length > 0 && (
                        <span className="text-slate-500 font-normal ml-2">
                          — {scene.entities.join(', ')}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-orange-600">unknown</span>
                  )}
                </div>
                {scene.fallbackReason && (
                  <div className="text-xs text-slate-500 mt-1 bg-slate-50 px-2 py-0.5 rounded inline-block">
                    {scene.fallbackReason === 'wikimedia_search_returned_0_results' && '📭 No Wikimedia results'}
                    {scene.fallbackReason === 'all_providers_failed' && '⚠️ All providers failed'}
                    {scene.fallbackReason === 'no_entities_detected' && 'ℹ️ No entities detected'}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ALERTS AND RECOMMENDATIONS */}
      {(blackBackgroundScenes.count > 0 || failedScenes.count > 0 || allEntities.size === 0) && (
        <div className="border-t border-slate-200 pt-4 space-y-3">
          <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
            <span className="text-base">⚠️</span> Issues Found
          </h4>
          <div className="space-y-2.5">
            {blackBackgroundScenes.count > 0 && (
              <div className="p-3 bg-red-50 rounded-lg border border-red-200 shadow-sm">
                <p className="text-sm text-red-800">
                  <strong className="font-semibold">{blackBackgroundScenes.count} scenes</strong> used black background fallback.
                  This occurs when no Wikimedia or stock images were found.
                </p>
              </div>
            )}
            {failedScenes.count > 0 && (
              <div className="p-3 bg-orange-50 rounded-lg border border-orange-200 shadow-sm">
                <p className="text-sm text-orange-800">
                  <strong className="font-semibold">{failedScenes.count} scenes</strong> failed to get any asset.
                  Check server logs for details.
                </p>
              </div>
            )}
            {allEntities.size === 0 && (
              <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 shadow-sm">
                <p className="text-sm text-blue-800 flex items-start gap-2">
                  <span className="flex-shrink-0">ℹ️</span>
                  <span>
                    <strong className="font-semibold">No entities detected</strong> in any scene.
                    Check server logs for "ENTITY DETECTION:" messages and verify Gemini API key is configured.
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
