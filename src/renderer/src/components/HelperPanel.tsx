import { useState } from 'react'
import '../assets/champion-list.css'
import '../assets/helper-panel.css'
import { data, iconFor } from '../lib/champions'
import { itemIconFor, items } from '../lib/items'
import { ROLE_LABEL } from '../lib/roles'
import { suggest, type Suggestion } from '../lib/suggest'

const emblems = items.filter((i) => i.kind === 'emblem' && i.trait)
const emblemByTrait = new Map(emblems.map((e) => [e.trait as string, e]))
const traitOptions = data.traits.map((t) => t.name).sort((a, b) => a.localeCompare(b))

interface HelperPanelProps {
  lockedIds: string[] // champions actuellement sur ton plateau
  onApply: (suggestion: Suggestion) => void
}

function HelperPanel({ lockedIds, onApply }: HelperPanelProps): React.JSX.Element {
  const [emblemCounts, setEmblemCounts] = useState<Record<string, number>>({})
  const [bonus, setBonus] = useState<string[]>([])
  const [size, setSize] = useState(8)
  const [maxCost, setMaxCost] = useState(5)
  const [useBoard, setUseBoard] = useState(false)
  const [results, setResults] = useState<Suggestion[] | null>(null)
  const [busy, setBusy] = useState(false)

  const changeEmblem = (trait: string, delta: number): void => {
    setEmblemCounts((prev) => {
      const n = Math.max(0, Math.min(4, (prev[trait] ?? 0) + delta))
      const next = { ...prev }
      if (n === 0) delete next[trait]
      else next[trait] = n
      return next
    })
  }

  const run = (): void => {
    setBusy(true)
    // Petit délai pour laisser l'écran afficher "Calcul…" avant le travail
    setTimeout(() => {
      const emblemList = Object.entries(emblemCounts).flatMap(([trait, n]) =>
        Array<string>(n).fill(trait)
      )
      setResults(
        suggest({
          size,
          emblems: emblemList,
          bonusTraits: bonus,
          lockedIds: useBoard ? lockedIds : [],
          maxCost
        })
      )
      setBusy(false)
    }, 20)
  }

  return (
    <aside className="champion-list helper-panel">
      <h2>Helper de compositions</h2>

      <div className="champion-scroll">
        <section className="helper-section">
          <h3>Mes emblèmes</h3>
          <div className="emblem-grid">
            {emblems.map((e) => {
              const count = emblemCounts[e.trait as string] ?? 0
              const icon = itemIconFor(e.id)
              return (
                <button
                  key={e.id}
                  className={`emblem-tile ${count > 0 ? 'selected' : ''}`}
                  title={`${e.name} (clic : +1, clic droit : −1)`}
                  onClick={() => changeEmblem(e.trait as string, 1)}
                  onContextMenu={(ev) => {
                    ev.preventDefault()
                    changeEmblem(e.trait as string, -1)
                  }}
                >
                  {icon ? <img src={icon} alt={e.name} draggable={false} /> : e.name[0]}
                  {count > 0 && <span className="badge">{count}</span>}
                </button>
              )
            })}
          </div>
          {emblems.length === 0 && (
            <p className="helper-hint">Aucun emblème trouvé : relance scripts/fetch-items.mjs.</p>
          )}
        </section>

        <section className="helper-section">
          <h3>Bonus de trait (augment)</h3>
          <select
            value=""
            onChange={(e) => e.target.value && setBonus((b) => [...b, e.target.value])}
          >
            <option value="">Ajouter un trait +1…</option>
            {traitOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <div className="chips">
            {bonus.map((t, i) => (
              <button
                key={`${t}-${i}`}
                className="chip"
                title="Retirer"
                onClick={() => setBonus((b) => b.filter((_, j) => j !== i))}
              >
                {t} +1 ✕
              </button>
            ))}
          </div>
          <p className="helper-hint">
            Pour les augments qui donnent un trait à toute l&apos;équipe.
          </p>
        </section>

        <section className="helper-section">
          <h3>Paramètres</h3>
          <label className="helper-row">
            Niveau (taille de l&apos;équipe)
            <input
              type="number"
              min={3}
              max={11}
              value={size}
              onChange={(e) => setSize(Math.max(3, Math.min(11, Number(e.target.value) || 8)))}
            />
          </label>
          <label className="helper-row">
            Coût maximum
            <select value={maxCost} onChange={(e) => setMaxCost(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="helper-row">
            <span>Garder les champions de mon plateau ({lockedIds.length})</span>
            <input
              type="checkbox"
              checked={useBoard}
              onChange={(e) => setUseBoard(e.target.checked)}
            />
          </label>
        </section>

        <button className="primary-btn" onClick={run} disabled={busy}>
          {busy ? 'Calcul…' : 'Trouver des compositions'}
        </button>

        {results && results.length === 0 && <p className="empty">Aucune composition trouvée.</p>}

        {results?.map((s, index) => {
          const holderMap = new Map<string, string[]>()
          for (const h of s.emblemHolders) {
            holderMap.set(h.championId, [...(holderMap.get(h.championId) ?? []), h.trait])
          }
          return (
            <div key={index} className="suggestion">
              <div className="suggestion-head">
                <strong>Compo #{index + 1}</strong>
                <span>score {s.score.toFixed(1)}</span>
              </div>

              <div className="suggestion-champs">
                {s.champions.map((c) => {
                  const icon = iconFor(c.id)
                  const held = holderMap.get(c.id) ?? []
                  return (
                    <div
                      key={c.id}
                      className={`sug-champ cost-${c.cost}`}
                      title={`${c.name} · ${ROLE_LABEL[c.role ?? 'fighter']}`}
                    >
                      {icon ? (
                        <img src={icon} alt={c.name} draggable={false} />
                      ) : (
                        <div className="icon-fallback">{c.name[0]}</div>
                      )}
                      {held.map((trait) => {
                        const emblem = emblemByTrait.get(trait)
                        const emblemIcon = emblem ? itemIconFor(emblem.id) : undefined
                        return (
                          <span key={trait} className="sug-emblem" title={`Emblème ${trait}`}>
                            {emblemIcon && <img src={emblemIcon} alt={trait} draggable={false} />}
                          </span>
                        )
                      })}
                    </div>
                  )
                })}
              </div>

              <div className="role-row">
                {ROLE_LABEL.tank} ×{s.roles.tank} · {ROLE_LABEL.fighter} ×{s.roles.fighter} ·{' '}
                {ROLE_LABEL.ranged} ×{s.roles.ranged}
              </div>

              <div className="trait-chips">
                {s.traits.map((t) => {
                  const style = t.breakpoints.length === 1 ? 'tier-3' : `tier-${Math.min(t.tier, 4)}`
                  return (
                    <span key={t.name} className={`trait-chip ${t.tier > 0 ? style : ''}`}>
                      {t.name} {t.count}
                      {t.boosted > 0 && ` (+${t.boosted})`}
                    </span>
                  )
                })}
              </div>

              {s.metaMatches.map((m) => (
                <div key={m.name} className="meta-match">
                  ≈ {m.tier ? `[${m.tier}] ` : ''}
                  {m.name} ({m.present}/{m.total}
                  {!m.carryPresent && ', carry absent'})
                </div>
              ))}

              <button className="apply-btn" onClick={() => onApply(s)}>
                Placer sur le plateau
              </button>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

export default HelperPanel