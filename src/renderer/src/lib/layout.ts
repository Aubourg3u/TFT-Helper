import type { Champion } from './types'

const ROWS = 4
const COLS = 7

const slotKey = (row: number, col: number): string => `board-${row}-${col}`

// Ordre de remplissage d'une rangée : du centre vers les bords
const CENTER_OUT = [3, 2, 4, 1, 5, 0, 6]
const INNER_OUT = [3, 2, 4, 1, 5] // sans les coins

const rowSlots = (row: number, cols: number[] = CENTER_OUT): string[] =>
  cols.map((col) => slotKey(row, col))

const ALL_SLOTS = Array.from({ length: ROWS * COLS }, (_, i) =>
  slotKey(Math.floor(i / COLS), i % COLS)
)

// Rangée 0 = en haut = au contact de l'ennemi. Rangée 3 = en bas = au fond.
const FRONT = [...rowSlots(0), ...rowSlots(1)]
const BACK_CORNERS = [slotKey(3, 0), slotKey(3, COLS - 1)]
const BACK = [...rowSlots(3, INNER_OUT), ...rowSlots(2)]

/**
 * Place une équipe sur le plateau.
 * Renvoie une table "case -> identifiant du champion".
 */
export function layoutTeam(champions: Champion[]): Record<string, string> {
  const result: Record<string, string> = {}
  const taken = new Set<string>()

  const place = (champion: Champion, preferred: string[]): void => {
    const slot =
      preferred.find((s) => !taken.has(s)) ?? ALL_SLOTS.find((s) => !taken.has(s))
    if (!slot) return
    taken.add(slot)
    result[slot] = champion.id
  }

  const roleOf = (c: Champion): NonNullable<Champion['role']> => c.role ?? 'fighter'

  // Tanks au centre de la ligne de front, puis les unités de mêlée de chaque côté.
  // Les moins chers au milieu : les plus chers (souvent des carrys) vont sur les flancs.
  const tanks = champions.filter((c) => roleOf(c) === 'tank').sort((a, b) => a.cost - b.cost)
  const fighters = champions
    .filter((c) => roleOf(c) === 'fighter')
    .sort((a, b) => a.cost - b.cost)
  for (const c of [...tanks, ...fighters]) place(c, FRONT)

  // Unités à distance : le plus cher (le carry) dans un coin du fond,
  // le deuxième dans l'autre coin, les autres entre les deux.
  const ranged = champions
    .filter((c) => roleOf(c) === 'ranged')
    .sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name))
  ranged.forEach((c, i) => place(c, i < BACK_CORNERS.length ? [BACK_CORNERS[i]] : BACK))

  return result
}