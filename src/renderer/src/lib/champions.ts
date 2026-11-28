import setData from '../data/set.json'
import type { SetData } from './types'

export const data = setData as SetData

export const championById = new Map(data.champions.map((c) => [c.id, c]))

const icons = import.meta.glob('../assets/champions/*.png', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

export const iconFor = (id: string): string | undefined => icons[`../assets/champions/${id}.png`]