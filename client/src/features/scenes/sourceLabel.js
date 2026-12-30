/** Short human label for where a visual came from. */
export function sourceLabel(asset) {
  if (!asset) return 'None'
  if (asset.source === 'user_swap') return 'Your pick'
  if (asset.source === 'wikipedia_source') return 'Wikipedia source'
  if (asset.primitive === 'cited_quote') return 'Quote card'
  if (asset.source === 'intent_card') return asset.fallbackReason === 'intent_stat' ? 'Stat card' : 'Concept card'
  if (asset.type === 'primitive') return 'Title card'
  if (asset.provider === 'wikimedia') return 'Wikimedia'
  if (asset.type === 'video') return 'Stock video'
  return 'Stock photo'
}
