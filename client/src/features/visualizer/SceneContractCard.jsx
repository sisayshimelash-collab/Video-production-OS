import { useState } from 'react'
import { StrategyBadge } from './StrategyBadge'
import { PrimitivePreview } from './PrimitivePreview'

/**
 * SceneContractCard
 *
 * Displays one scene with its visual contract.
 * Collapsed: shows scene number, primitive badge, keywords, duration, emotional peak flag.
 * Expanded: shows the live graphic preview + full contract data.
 */
export function SceneContractCard({ scene }) {
  const [expanded, setExpanded] = useState(false)

  const contract   = scene.visualContract
  const primitive  = contract?.visualPrimitive || 'stock'
  const keywords   = contract?.assetFallback?.searchKeywords || scene.visualPrompt || '—'
  const isEmotional = contract?.emotionalPeak === true
  const hasPreview = ['stat_card', 'comparison_chart', 'quote_card', 'timeline_card'].includes(primitive)

  return (
    <div className="bg-white border border-zinc-100 rounded-lg overflow-hidden">

      {/* Collapsed row — always visible */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full text-left p-3 hover:bg-zinc-50 transition-colors"
      >
        <div className="flex items-center gap-2">

          {/* Scene number */}
          <span className="text-xs font-mono text-zinc-300 w-6 shrink-0">
            {String(scene.index + 1).padStart(2, '0')}
          </span>

          {/* Primitive badge */}
          <StrategyBadge primitive={primitive} size="xs" />

          {/* Emotional peak indicator */}
          {isEmotional && (
            <span className="text-[10px] bg-red-50 text-red-500 border border-red-100 px-1.5 py-0.5 rounded-full font-medium">
              peak
            </span>
          )}

          {/* Narrative phase indicator */}
          {scene.narrativeContext?.phase && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium border ${getPhaseStyle(scene.narrativeContext.phase)}`}>
              {scene.narrativeContext.phase.replace(/_/g, ' ')}
            </span>
          )}

          {/* Keywords */}
          <span className="text-[11px] text-zinc-400 truncate flex-1 mx-1">
            {keywords}
          </span>

          {/* Duration + expand chevron */}
          <span className="text-[10px] text-zinc-300 shrink-0">
            ~{Math.round(scene.durationHint)}s
          </span>
          <span className={`text-zinc-300 text-[10px] transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}>
            ▼
          </span>

        </div>

        {/* Scene text preview — always visible, single line */}
        <p className="text-[11px] text-zinc-500 leading-relaxed truncate mt-1 pl-8">
          {scene.text}
        </p>
      </button>

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-zinc-100 p-3 space-y-3 bg-zinc-50">

          {/* Full scene text */}
          <div>
            <p className="text-[10px] font-medium text-zinc-400 uppercase tracking-wider mb-1">
              Narration
            </p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {scene.text}
            </p>
          </div>

          {/* Live graphic preview */}
          {hasPreview && contract && (
            <div>
              <p className="text-[10px] font-medium text-zinc-400 uppercase tracking-wider mb-1">
                Graphic Preview
              </p>
              <PrimitivePreview
                visualContract={contract}
                className="w-full"
              />
            </div>
          )}

          {/* Narrative context display */}
          {scene.narrativeContext && (
            <div className="bg-purple-50 border border-purple-100 rounded p-2 space-y-1">
              <p className="text-[10px] font-medium text-purple-600 uppercase tracking-wider">
                🧠 Narrative Context
              </p>
              <div className="grid grid-cols-3 gap-2 text-[10px]">
                <div>
                  <span className="text-purple-500 font-medium">Phase:</span>{' '}
                  <span className="text-purple-700">{scene.narrativeContext.phase?.replace(/_/g, ' ')}</span>
                </div>
                <div>
                  <span className="text-purple-500 font-medium">Position:</span>{' '}
                  <span className="text-purple-700">{(scene.narrativeContext.position * 100).toFixed(0)}%</span>
                </div>
                <div>
                  <span className="text-purple-500 font-medium">Intensity:</span>{' '}
                  <span className="text-purple-700">{(scene.narrativeContext.emotionalIntensity * 100).toFixed(0)}%</span>
                </div>
              </div>
            </div>
          )}

          {/* Contract data grid */}
          <div className="grid grid-cols-2 gap-2">
            <ContractField label="Primitive" value={primitive} />
            <ContractField label="Style" value={contract?.assetFallback?.styleProfile || '—'} />
            <ContractField label="Keywords" value={keywords} />
            <ContractField label="Emotional Peak" value={isEmotional ? 'Yes' : 'No'} highlight={isEmotional} />
          </div>

          {/* Component data — show raw JSON for stat/chart/quote/timeline */}
          {contract?.componentData && (
            <div>
              <p className="text-[10px] font-medium text-zinc-400 uppercase tracking-wider mb-1">
                Data
              </p>
              <pre className="text-[10px] text-zinc-500 bg-white border border-zinc-100 rounded p-2 overflow-x-auto">
                {JSON.stringify(contract.componentData, null, 2)}
              </pre>
            </div>
          )}

        </div>
      )}
    </div>
  )
}

function ContractField({ label, value, highlight }) {
  return (
    <div className="bg-white border border-zinc-100 rounded p-2">
      <p className="text-[9px] font-medium text-zinc-400 uppercase tracking-wider mb-0.5">
        {label}
      </p>
      <p className={`text-[11px] font-medium truncate ${highlight ? 'text-red-500' : 'text-zinc-700'}`}>
        {value}
      </p>
    </div>
  )
}

function getPhaseStyle(phase) {
  const styles = {
    'introduction': 'bg-blue-50 text-blue-600 border-blue-200',
    'rising_action': 'bg-amber-50 text-amber-600 border-amber-200',
    'climax': 'bg-red-50 text-red-600 border-red-200',
    'falling_action': 'bg-orange-50 text-orange-600 border-orange-200',
    'resolution': 'bg-green-50 text-green-600 border-green-200'
  }
  return styles[phase] || 'bg-zinc-50 text-zinc-600 border-zinc-200'
}
