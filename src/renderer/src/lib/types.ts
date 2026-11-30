export type Role = 'tank' | 'fighter' | 'ranged'

export interface Champion {
  id: string
  name: string
  cost: number
  traits: string[]
  role?: Role
}

export interface Trait {
  name: string
  breakpoints: number[]
}

export interface SetData {
  champions: Champion[]
  traits: Trait[]
}

export interface Item {
  id: string
  name: string
  kind: 'component' | 'completed' | 'emblem'
  trait?: string // pour les emblèmes : le trait accordé
  components?: string[] // recette (2 composants)
}

export interface PlacedUnit {
  championId: string
  items: string[]
}