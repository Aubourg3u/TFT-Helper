import { useMemo, useState } from 'react'
import '../assets/champion-list.css'
import { data, iconFor } from '../lib/champions'
import { DND_TYPE, getPayload, setPayload, type DragPayload } from '../lib/dnd'
import type { Champion } from '../lib/types'
import { ROLE_LABEL } from '../lib/roles'

interface ChampionListProps {
  placedCounts: Record<string, number>
  onRemove: (slotKey: string) => void
}

function ChampionList({ placedCounts, onRemove }: ChampionListProps): React.JSX.Element {
  const [search, setSearch] = useState('')
  const [dragOver, setDragOver] = useState(false)

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = data.champions.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.traits.some((t) => t.toLowerCase().includes(q))
    )
    const byCost = new Map<number, Champion[]>()
    for (const c of filtered) {
      byCost.set(c.cost, [...(byCost.get(c.cost) ?? []), c])
    }
    return [...byCost.entries()].sort((a, b) => a[0] - b[0])
  }, [search])

  // Déposer un champion du plateau sur la liste = le retirer du plateau
  const handleDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    setDragOver(false)
    const payload: DragPayload | null = getPayload(e)
    if (payload?.from === 'slot') onRemove(payload.slotKey)
  }

  return (
    <aside
      className={`champion-list ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DND_TYPE)) return
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false)
      }}
      onDrop={handleDrop}
    >
      <h2>Champions ({data.champions.length})</h2>
      <input
        type="search"
        placeholder="Rechercher un champion ou un trait…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="champion-scroll">
        {groups.map(([cost, champs]) => (
          <section key={cost}>
            <h3 className={`cost-title cost-${cost}`}>{cost} ★ coût</h3>
            {champs.map((c) => {
              const icon = iconFor(c.id)
              const count = placedCounts[c.id] ?? 0
              return (
                <div
                  key={c.id}
                  className={`champion cost-${c.cost}`}
                  draggable
                  onDragStart={(e) => setPayload(e, { from: 'list', championId: c.id })}
                >
                  {icon ? (
                    <img src={icon} alt={c.name} draggable={false} />
                  ) : (
                    <div className="icon-fallback">{c.name[0]}</div>
                  )}
                  <div className="champion-info">
                    <span className="champion-name">{c.name}</span>
                    <span className="champion-traits">
                      {ROLE_LABEL[c.role ?? 'fighter']} · {c.traits.join(' · ')}
                    </span>
                  </div>
                  {count > 0 && <span className="count-badge">×{count}</span>}
                </div>
              )
            })}
          </section>
        ))}
        {groups.length === 0 && <p className="empty">Aucun résultat</p>}
      </div>
    </aside>
  )
}

export default ChampionList