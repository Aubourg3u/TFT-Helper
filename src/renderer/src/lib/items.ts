import itemsData from '../data/items.json'
import type { Item, PlacedUnit } from './types'

export const MAX_ITEMS = 3

export const items = (itemsData as { items: Item[] }).items
export const itemById = new Map(items.map((i) => [i.id, i]))

const icons = import.meta.glob('../assets/items/*.png', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

export const itemIconFor = (id: string): string | undefined => icons[`../assets/items/${id}.png`]

// Recettes : deux composants (dans n'importe quel ordre) -> objet complet
const recipeKey = (a: string, b: string): string => [a, b].sort().join('|')
const recipes = new Map(
  items
    .filter((i) => i.kind !== 'component' && i.components?.length === 2)
    .map((i) => [recipeKey(i.components![0], i.components![1]), i.id])
)

export const combine = (a: string, b: string): string | undefined => recipes.get(recipeKey(a, b))

// Tente d'ajouter un objet à une unité. Renvoie null si c'est impossible
// (3 objets déjà portés, emblème en double...).
export function addItemToUnit(unit: PlacedUnit, itemId: string): PlacedUnit | null {
  const item = itemById.get(itemId)
  if (!item) return null

  // Un composant posé à côté d'un autre composant compatible fusionne
  if (item.kind === 'component') {
    for (let i = 0; i < unit.items.length; i++) {
      if (itemById.get(unit.items[i])?.kind !== 'component') continue
      const crafted = combine(unit.items[i], itemId)
      if (!crafted) continue
      if (itemById.get(crafted)?.kind === 'emblem' && unit.items.includes(crafted)) return null
      const next = [...unit.items]
      next[i] = crafted
      return { ...unit, items: next }
    }
  }

  if (unit.items.length >= MAX_ITEMS) return null
  if (item.kind === 'emblem' && unit.items.includes(itemId)) return null
  return { ...unit, items: [...unit.items, itemId] }
}