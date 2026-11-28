import { useMemo, useState } from 'react'
import Board from './components/Board'
import ChampionList from './components/ChampionList'
import ItemList from './components/ItemList'
import TraitPanel from './components/TraitPanel'
import type { DragPayload } from './lib/dnd'
import { addItemToUnit } from './lib/items'
import type { PlacedUnit } from './lib/types'

function App(): React.JSX.Element {
  // clé de la case ("board-0-3", "bench-2"...) -> unité posée (champion + objets)
  const [placements, setPlacements] = useState<Record<string, PlacedUnit>>({})
  const [tab, setTab] = useState<'champions' | 'items'>('champions')

  // Nombre d'exemplaires posés de chaque champion (plateau + banc)
  const placedCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const unit of Object.values(placements)) {
      counts[unit.championId] = (counts[unit.championId] ?? 0) + 1
    }
    return counts
  }, [placements])

  const handleDrop = (targetKey: string, payload: DragPayload): void => {
    setPlacements((prev) => {
      const next = { ...prev }

      switch (payload.from) {
        // Champion depuis la liste : nouvel exemplaire (si la case est occupée,
        // le champion est remplacé et garde les objets de la case)
        case 'list': {
          next[targetKey] = {
            championId: payload.championId,
            items: prev[targetKey]?.items ?? []
          }
          return next
        }

        // Champion déjà posé : déplacement ou échange (les objets suivent)
        case 'slot': {
          if (payload.slotKey === targetKey) return prev
          const moving = prev[payload.slotKey]
          if (!moving) return prev
          const displaced = prev[targetKey]
          next[targetKey] = moving
          if (displaced) next[payload.slotKey] = displaced
          else delete next[payload.slotKey]
          return next
        }

        // Objet depuis la liste : doit être déposé sur une unité
        case 'item-list': {
          const unit = prev[targetKey]
          if (!unit) return prev
          const updated = addItemToUnit(unit, payload.itemId)
          if (!updated) return prev
          next[targetKey] = updated
          return next
        }

        // Objet pris sur une unité et donné à une autre
        case 'unit-item': {
          if (payload.slotKey === targetKey) return prev
          const source = prev[payload.slotKey]
          const target = prev[targetKey]
          const itemId = source?.items[payload.index]
          if (!source || !target || !itemId) return prev
          const updated = addItemToUnit(target, itemId)
          if (!updated) return prev
          next[targetKey] = updated
          next[payload.slotKey] = {
            ...source,
            items: source.items.filter((_, i) => i !== payload.index)
          }
          return next
        }
      }
    })
  }

  const handleRemove = (slotKey: string): void => {
    setPlacements((prev) => {
      const next = { ...prev }
      delete next[slotKey]
      return next
    })
  }

  const handleRemoveItem = (slotKey: string, index: number): void => {
    setPlacements((prev) => {
      const unit = prev[slotKey]
      if (!unit) return prev
      return { ...prev, [slotKey]: { ...unit, items: unit.items.filter((_, i) => i !== index) } }
    })
  }

  return (
    <main className="app">
      <TraitPanel placements={placements} />

      <div className="board-area">
        <Board
          placements={placements}
          onDrop={handleDrop}
          onRemove={handleRemove}
          onRemoveItem={handleRemoveItem}
        />
      </div>

      <div className="right-column">
        <div className="tabs">
          <button
            className={tab === 'champions' ? 'active' : ''}
            onClick={() => setTab('champions')}
          >
            Champions
          </button>
          <button className={tab === 'items' ? 'active' : ''} onClick={() => setTab('items')}>
            Objets
          </button>
        </div>
        <div className="tab-content">
          <div className="tab-pane" hidden={tab !== 'champions'}>
            <ChampionList placedCounts={placedCounts} onRemove={handleRemove} />
          </div>
          <div className="tab-pane" hidden={tab !== 'items'}>
            <ItemList onRemoveItem={handleRemoveItem} />
          </div>
        </div>
      </div>
    </main>
  )
}

export default App