import { championById, data } from './champions'
import { itemById } from './items'
import type { PlacedUnit } from './types'

export interface TraitStatus {
  name: string
  count: number
  breakpoints: number[]
  tier: number // nombre de paliers atteints (0 = inactif)
  active: boolean
}

const traitByName = new Map(data.traits.map((t) => [t.name, t]))

export function computeTraits(placements: Record<string, PlacedUnit>): TraitStatus[] {
  // Pour chaque champion unique sur le plateau (banc ignoré) :
  // ses traits de base + ceux accordés par les emblèmes de ses exemplaires.
  const traitsByChampion = new Map<string, Set<string>>()

  for (const [key, unit] of Object.entries(placements)) {
    if (!key.startsWith('board-')) continue
    const champion = championById.get(unit.championId)
    if (!champion) continue

    const traits = traitsByChampion.get(champion.id) ?? new Set(champion.traits)
    for (const itemId of unit.items) {
      const item = itemById.get(itemId)
      if (item?.kind === 'emblem' && item.trait) traits.add(item.trait)
    }
    traitsByChampion.set(champion.id, traits)
  }

  // Chaque champion unique compte une fois pour chacun de ses traits
  const counts = new Map<string, number>()
  for (const traits of traitsByChampion.values()) {
    for (const trait of traits) counts.set(trait, (counts.get(trait) ?? 0) + 1)
  }

  const result: TraitStatus[] = []
  for (const [name, count] of counts) {
    const breakpoints = [...new Set(traitByName.get(name)?.breakpoints ?? [])].sort(
      (a, b) => a - b
    )
    const tier = breakpoints.filter((b) => count >= b).length
    result.push({ name, count, breakpoints, tier, active: tier > 0 })
  }

  return result.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      b.tier - a.tier ||
      b.count - a.count ||
      a.name.localeCompare(b.name)
  )
}