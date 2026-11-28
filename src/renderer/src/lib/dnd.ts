export const DND_TYPE = 'application/x-tft-unit'

// Ce qu'on transporte pendant un glisser
export type DragPayload =
  | { from: 'list'; championId: string } // champion depuis la liste
  | { from: 'slot'; slotKey: string } // champion déjà posé
  | { from: 'item-list'; itemId: string } // objet depuis la liste
  | { from: 'unit-item'; slotKey: string; index: number } // objet porté par une unité

export function setPayload(e: React.DragEvent, payload: DragPayload): void {
  e.dataTransfer.setData(DND_TYPE, JSON.stringify(payload))
  e.dataTransfer.effectAllowed = 'move'
}

export function getPayload(e: React.DragEvent): DragPayload | null {
  try {
    const raw = e.dataTransfer.getData(DND_TYPE)
    return raw ? (JSON.parse(raw) as DragPayload) : null
  } catch {
    return null
  }
}