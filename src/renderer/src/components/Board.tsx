import { useState } from 'react'
import '../assets/board.css'
import { championById, iconFor } from '../lib/champions'
import { DND_TYPE, getPayload, setPayload, type DragPayload } from '../lib/dnd'
import { itemById, itemIconFor } from '../lib/items'
import type { PlacedUnit } from '../lib/types'

const ROWS = 4
const COLS = 7
const BENCH_SLOTS = 9

interface BoardProps {
  placements: Record<string, PlacedUnit>
  onDrop: (slotKey: string, payload: DragPayload) => void
  onRemove: (slotKey: string) => void
  onRemoveItem: (slotKey: string, index: number) => void
}

interface UnitProps {
  slotKey: string
  unit: PlacedUnit
  onRemove: (slotKey: string) => void
  onRemoveItem: (slotKey: string, index: number) => void
}

function Unit({ slotKey, unit, onRemove, onRemoveItem }: UnitProps): React.JSX.Element | null {
  const champion = championById.get(unit.championId)
  if (!champion) return null
  const icon = iconFor(champion.id)

  return (
    <div
      className="unit"
      draggable
      title={`${champion.name} (clic droit pour retirer)`}
      onDragStart={(e) => setPayload(e, { from: 'slot', slotKey })}
      onContextMenu={(e) => {
        e.preventDefault()
        onRemove(slotKey)
      }}
    >
      {icon ? (
        <img src={icon} alt={champion.name} draggable={false} />
      ) : (
        <span>{champion.name[0]}</span>
      )}

      <div className="unit-items">
        {unit.items.map((itemId, index) => {
          const item = itemById.get(itemId)
          const itemIcon = itemIconFor(itemId)
          return (
            <div
              key={`${itemId}-${index}`}
              className={`unit-item ${item?.kind ?? ''}`}
              draggable
              title={`${item?.name ?? itemId} (clic droit pour retirer)`}
              onDragStart={(e) => {
                e.stopPropagation() // sinon c'est l'unité entière qui serait glissée
                setPayload(e, { from: 'unit-item', slotKey, index })
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onRemoveItem(slotKey, index)
              }}
            >
              {itemIcon ? (
                <img src={itemIcon} alt={item?.name ?? itemId} draggable={false} />
              ) : (
                <span>{(item?.name ?? '?')[0]}</span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Board({ placements, onDrop, onRemove, onRemoveItem }: BoardProps): React.JSX.Element {
  const [overKey, setOverKey] = useState<string | null>(null)

  const dropProps = (key: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DND_TYPE)) return
      e.preventDefault()
      setOverKey(key)
    },
    onDragLeave: () => setOverKey((prev) => (prev === key ? null : prev)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      setOverKey(null)
      const payload = getPayload(e)
      if (payload) onDrop(key, payload)
    }
  })

  const slotClass = (base: string, key: string): string => {
    const unit = placements[key]
    const champion = unit ? championById.get(unit.championId) : undefined
    return [
      base,
      champion ? `filled cost-${champion.cost}` : '',
      overKey === key ? 'drag-over' : ''
    ]
      .filter(Boolean)
      .join(' ')
  }

  const renderUnit = (key: string): React.JSX.Element | null =>
    placements[key] ? (
      <Unit slotKey={key} unit={placements[key]} onRemove={onRemove} onRemoveItem={onRemoveItem} />
    ) : null

  return (
    <div className="board-wrapper">
      <div className="board">
        {Array.from({ length: ROWS }, (_, row) => (
          <div key={row} className={`hex-row ${row % 2 === 1 ? 'offset' : ''}`}>
            {Array.from({ length: COLS }, (_, col) => {
              const key = `board-${row}-${col}`
              return (
                <div key={key} className={slotClass('hex', key)} {...dropProps(key)}>
                  {renderUnit(key)}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      <div className="bench">
        {Array.from({ length: BENCH_SLOTS }, (_, i) => {
          const key = `bench-${i}`
          return (
            <div key={key} className={slotClass('bench-slot', key)} {...dropProps(key)}>
              {renderUnit(key)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default Board