import { useMemo, useState } from 'react'
import Board from './components/Board'
import ChampionList from './components/ChampionList'
import HelperPanel from './components/HelperPanel'
import ItemList from './components/ItemList'
import TraitPanel from './components/TraitPanel'
import type { DragPayload } from './lib/dnd'
import { addItemToUnit, items } from './lib/items'
import type { Suggestion } from './lib/suggest'
import type { PlacedUnit } from './lib/types'
import { layoutTeam } from './lib/layout'

const emblemItemByTrait = new Map(
  items.filter((i) => i.kind === 'emblem' && i.trait).map((i) => [i.trait as string, i.id])
)

type Tab = 'champions' | 'items' | 'helper'

function App(): React.JSX.Element {
  // clé de la case ("board-0-3", "bench-2"...) -> unité posée (champion + objets)
  const [placements, setPlacements] = useState<Record<string, PlacedUnit>>({})
  const [tab, setTab] = useState<Tab>('champions')

  // Nombre d'exemplaires posés de chaque champion (plateau + banc)
  const placedCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const unit of Object.values(placements)) {
      counts[unit.championId] = (counts[unit.championId] ?? 0) + 1
    }
    return counts
  }, [placements])

  // Champions présents sur le plateau, transmis au helper
  const lockedIds = useMemo(
    () => [...new Set(Object.values(placements).map((u) => u.championId))],
    [placements]
  )

  const handleDrop = (targetKey: string, payload: DragPayload): void => {
    setPlacements((prev) => {
      const next = { ...prev }

      switch (payload.from) {
        case 'list': {
          next[targetKey] = {
            championId: payload.championId,
            items: prev[targetKey]?.items ?? []
          }
          return next
        }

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

        case 'item-list': {
          const unit = prev[targetKey]
          if (!unit) return prev
          const updated = addItemToUnit(unit, payload.itemId)
          if (!updated) return prev
          next[targetKey] = updated
          return next
        }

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

  // Remplace le plateau par la composition suggérée, déjà placée et équipée
  const handleApplySuggestion = (suggestion: Suggestion): void => {
    // Emblèmes à équiper : champion -> liste d'objets
    const itemsByChampion = new Map<string, string[]>()
    for (const holder of suggestion.emblemHolders) {
      const itemId = emblemItemByTrait.get(holder.trait)
      if (!itemId) continue
      itemsByChampion.set(holder.championId, [
        ...(itemsByChampion.get(holder.championId) ?? []),
        itemId
      ])
    }

    // Position de chaque champion sur le plateau
    const layout = layoutTeam(suggestion.champions)

    const next: Record<string, PlacedUnit> = {}
    for (const [slot, championId] of Object.entries(layout)) {
      next[slot] = { championId, items: itemsByChampion.get(championId) ?? [] }
    }
    setPlacements(next)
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
          <button className={tab === 'champions' ? 'active' : ''} onClick={() => setTab('champions')}>
            Champions
          </button>
          <button className={tab === 'items' ? 'active' : ''} onClick={() => setTab('items')}>
            Objets
          </button>
          <button className={tab === 'helper' ? 'active' : ''} onClick={() => setTab('helper')}>
            Helper
          </button>
        </div>
        <div className="tab-content">
          <div className="tab-pane" hidden={tab !== 'champions'}>
            <ChampionList placedCounts={placedCounts} onRemove={handleRemove} />
          </div>
          <div className="tab-pane" hidden={tab !== 'items'}>
            <ItemList onRemoveItem={handleRemoveItem} />
          </div>
          <div className="tab-pane" hidden={tab !== 'helper'}>
            <HelperPanel lockedIds={lockedIds} onApply={handleApplySuggestion} />
          </div>
        </div>
      </div>
    </main>
  )
}

export default App