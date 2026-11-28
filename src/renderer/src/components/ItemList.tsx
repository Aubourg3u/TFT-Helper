import { useMemo, useState } from 'react'
import '../assets/champion-list.css'
import '../assets/item-list.css'
import { DND_TYPE, getPayload, setPayload } from '../lib/dnd'
import { itemById, itemIconFor, items } from '../lib/items'
import type { Item } from '../lib/types'

const SECTIONS: { kind: Item['kind']; title: string }[] = [
  { kind: 'component', title: 'Composants' },
  { kind: 'completed', title: 'Objets complets' },
  { kind: 'emblem', title: 'Emblèmes' }
]

interface ItemListProps {
  onRemoveItem: (slotKey: string, index: number) => void
}

function tooltip(item: Item): string {
  if (!item.components) return item.name
  const recipe = item.components.map((id) => itemById.get(id)?.name ?? '?').join(' + ')
  return `${item.name} (${recipe})`
}

function ItemList({ onRemoveItem }: ItemListProps): React.JSX.Element {
  const [search, setSearch] = useState('')
  const [dragOver, setDragOver] = useState(false)

  const sections = useMemo(() => {
    const q = search.trim().toLowerCase()
    return SECTIONS.map((s) => ({
      ...s,
      items: items.filter(
        (i) =>
          i.kind === s.kind &&
          (i.name.toLowerCase().includes(q) || (i.trait ?? '').toLowerCase().includes(q))
      )
    })).filter((s) => s.items.length > 0)
  }, [search])

  // Déposer un objet porté par une unité sur la liste = le retirer
  const handleDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    setDragOver(false)
    const payload = getPayload(e)
    if (payload?.from === 'unit-item') onRemoveItem(payload.slotKey, payload.index)
  }

  return (
    <aside
      className={`champion-list item-list ${dragOver ? 'drag-over' : ''}`}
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
      <h2>Objets ({items.length})</h2>
      <input
        type="search"
        placeholder="Rechercher un objet ou un trait…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="champion-scroll">
        {sections.map((s) => (
          <section key={s.kind}>
            <h3 className="item-section-title">{s.title}</h3>
            <div className="item-grid">
              {s.items.map((item) => {
                const icon = itemIconFor(item.id)
                return (
                  <div
                    key={item.id}
                    className={`item-tile ${item.kind}`}
                    title={tooltip(item)}
                    draggable
                    onDragStart={(e) => setPayload(e, { from: 'item-list', itemId: item.id })}
                  >
                    {icon ? (
                      <img src={icon} alt={item.name} draggable={false} />
                    ) : (
                      <span>{item.name[0]}</span>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
        {sections.length === 0 && <p className="empty">Aucun résultat</p>}
      </div>
    </aside>
  )
}

export default ItemList