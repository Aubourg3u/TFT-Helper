import { useMemo } from 'react'
import '../assets/trait-panel.css'
import { computeTraits } from '../lib/traits'
import type { PlacedUnit } from '../lib/types'

interface TraitPanelProps {
  placements: Record<string, PlacedUnit>
}

function TraitPanel({ placements }: TraitPanelProps): React.JSX.Element {
  const traits = useMemo(() => computeTraits(placements), [placements])
  const boardCount = Object.keys(placements).filter((k) => k.startsWith('board-')).length

  return (
    <aside className="trait-panel">
      <h2>Traits</h2>
      <p className="trait-subtitle">{boardCount} unité(s) sur le plateau</p>

      <div className="trait-scroll">
        {traits.map((t) => {
          // Un trait avec un seul palier (trait unique) est affiché en or
          const style = t.breakpoints.length === 1 ? 'tier-3' : `tier-${Math.min(t.tier, 4)}`
          return (
            <div key={t.name} className={`trait ${t.active ? 'active' : 'inactive'} ${style}`}>
              <div className="trait-badge">{t.count}</div>
              <div className="trait-info">
                <span className="trait-name">{t.name}</span>
                <span className="trait-breakpoints">
                  {t.breakpoints.map((b, i) => (
                    <span key={b} className={t.count >= b ? 'reached' : ''}>
                      {i > 0 && ' › '}
                      {b}
                    </span>
                  ))}
                </span>
              </div>
            </div>
          )
        })}
        {traits.length === 0 && (
          <p className="empty">Pose des champions sur le plateau pour voir les traits.</p>
        )}
      </div>
    </aside>
  )
}

export default TraitPanel