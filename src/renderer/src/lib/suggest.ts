import { data } from './champions'
import type { Champion } from './types'

export interface SuggestOptions {
  size: number // taille de l'équipe (= niveau)
  emblems: string[] // un trait par emblème possédé (ex : ['Blossom', 'Blossom', 'Brawler'])
  bonusTraits: string[] // +1 de trait pour l'équipe (augment)
  lockedIds: string[] // champions à garder dans l'équipe
  maxCost: number
  limit?: number
}

export interface SuggestedTrait {
  name: string
  count: number
  breakpoints: number[]
  tier: number
  boosted: number // +N apportés par emblèmes et augments
}

export interface EmblemHolder {
  trait: string
  championId: string
}

export interface Suggestion {
  champions: Champion[]
  traits: SuggestedTrait[]
  emblemHolders: EmblemHolder[]
  score: number
}

// ---------- Réglages du score (à ajuster selon ce que tu observes) ----------
const FOCUS_WEIGHT = 1.5 // multiplicateur des traits demandés (emblèmes / augments)
const ANCHOR_WEIGHT = 1.6 // multiplicateur temporaire pour explorer des compos variées
const PARTIAL = 0.35 // crédit pour un palier à moitié atteint
const COST_PENALTY = 0.1 // léger avantage aux champions peu chers
const BEAM_MAIN = 40
const BEAM_ANCHOR = 15

// ---------- Préparation des données (une seule fois) ----------
const champions = data.champions

const traitIndex = new Map<string, number>()
const traitNames: string[] = []
const breakpoints: number[][] = []

function traitId(name: string): number {
  let id = traitIndex.get(name)
  if (id === undefined) {
    id = traitNames.length
    traitIndex.set(name, id)
    traitNames.push(name)
    const trait = data.traits.find((t) => t.name === name)
    breakpoints.push([...new Set(trait?.breakpoints ?? [])].sort((a, b) => a - b))
  }
  return id
}

data.traits.forEach((t) => traitId(t.name))
const championTraits = champions.map((c) => [...new Set(c.traits)].map(traitId))
const championIndex = new Map(champions.map((c, i) => [c.id, i]))

const TRAIT_COUNT = traitNames.length
const buffer = new Int16Array(TRAIT_COUNT) // réutilisé à chaque calcul pour aller vite

interface Context {
  size: number
  emblemCount: number[] // nombre d'emblèmes par trait
  emblemTraits: number[] // traits ayant au moins un emblème
  bonusTraits: number[]
  focus: Set<number>
  weights: number[]
}

// ---------- Score ----------
const pointsFor = (index: number, size: number): number => (size <= 1 ? 1 : 2 + 2 * index)

function traitScore(count: number, bps: number[]): number {
  let value = 0
  let reached = -1
  for (let i = 0; i < bps.length; i++) {
    if (count >= bps[i]) {
      value += pointsFor(i, bps[i])
      reached = i
    }
  }
  // Crédit partiel vers le palier suivant : sert de "boussole" à la recherche
  const next = bps[reached + 1]
  if (next !== undefined) {
    const prev = reached >= 0 ? bps[reached] : 0
    value += pointsFor(reached + 1, next) * PARTIAL * ((count - prev) / (next - prev))
  }
  return value
}

function fillCounts(team: number[], ctx: Context): void {
  buffer.fill(0)
  for (const ci of team) for (const t of championTraits[ci]) buffer[t]++
  // Un emblème ne compte que s'il a un porteur n'ayant pas déjà le trait
  for (const t of ctx.emblemTraits) {
    buffer[t] += Math.min(ctx.emblemCount[t], team.length - buffer[t])
  }
  for (const t of ctx.bonusTraits) buffer[t]++
}

function scoreTeam(team: number[], ctx: Context): number {
  fillCounts(team, ctx)
  let total = 0
  for (let t = 0; t < TRAIT_COUNT; t++) {
    if (buffer[t] > 0) total += traitScore(buffer[t], breakpoints[t]) * ctx.weights[t]
  }
  for (const ci of team) total -= COST_PENALTY * champions[ci].cost
  return total
}

// ---------- Recherche ----------
function beamSearch(pool: number[], seed: number[], ctx: Context, width: number): number[][] {
  let beam: number[][] = [seed]
  for (let n = seed.length; n < ctx.size; n++) {
    const next = new Map<string, { team: number[]; score: number }>()
    for (const team of beam) {
      for (const ci of pool) {
        if (team.includes(ci)) continue
        const candidate = [...team, ci].sort((a, b) => a - b)
        const key = candidate.join(',')
        if (next.has(key)) continue
        next.set(key, { team: candidate, score: scoreTeam(candidate, ctx) })
      }
    }
    if (next.size === 0) break
    beam = [...next.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, width)
      .map((s) => s.team)
  }
  return beam
}

function assignHolders(team: number[], ctx: Context): EmblemHolder[] {
  const holders: EmblemHolder[] = []
  for (const t of ctx.emblemTraits) {
    // Porteurs possibles : champions sans le trait, les plus chers d'abord (probables carrys)
    const candidates = team
      .filter((ci) => !championTraits[ci].includes(t))
      .sort((a, b) => champions[b].cost - champions[a].cost)
    for (const ci of candidates.slice(0, ctx.emblemCount[t])) {
      holders.push({ trait: traitNames[t], championId: champions[ci].id })
    }
  }
  return holders
}

function describe(team: number[], ctx: Context, score: number): Suggestion {
  const base = new Array<number>(TRAIT_COUNT).fill(0)
  for (const ci of team) for (const t of championTraits[ci]) base[t]++

  fillCounts(team, ctx)
  const traits: SuggestedTrait[] = []
  for (let t = 0; t < TRAIT_COUNT; t++) {
    const count = buffer[t]
    if (count === 0) continue
    const tier = breakpoints[t].filter((b) => count >= b).length
    if (tier > 0 || ctx.focus.has(t)) {
      traits.push({
        name: traitNames[t],
        count,
        breakpoints: breakpoints[t],
        tier,
        boosted: count - base[t]
      })
    }
  }
  traits.sort((a, b) => b.tier - a.tier || b.count - a.count || a.name.localeCompare(b.name))

  const sorted = [...team].sort(
    (a, b) => champions[a].cost - champions[b].cost || champions[a].name.localeCompare(champions[b].name)
  )

  return {
    champions: sorted.map((ci) => champions[ci]),
    traits,
    emblemHolders: assignHolders(team, ctx),
    score
  }
}

export function suggest(opts: SuggestOptions): Suggestion[] {
  const size = Math.max(1, Math.min(opts.size, champions.length))
  const limit = opts.limit ?? 5

  const emblemCount = new Array<number>(TRAIT_COUNT).fill(0)
  for (const name of opts.emblems) {
    const id = traitIndex.get(name)
    if (id !== undefined) emblemCount[id]++
  }
  const emblemTraits = emblemCount.flatMap((n, i) => (n > 0 ? [i] : []))
  const bonusTraits = opts.bonusTraits.flatMap((name) => {
    const id = traitIndex.get(name)
    return id === undefined ? [] : [id]
  })
  const focus = new Set([...emblemTraits, ...bonusTraits])

  const baseCtx: Context = {
    size,
    emblemCount,
    emblemTraits,
    bonusTraits,
    focus,
    weights: traitNames.map((_, i) => (focus.has(i) ? FOCUS_WEIGHT : 1))
  }

  const seed = opts.lockedIds
    .map((id) => championIndex.get(id))
    .filter((i): i is number => i !== undefined)
    .slice(0, size)
  const pool = champions
    .map((_, i) => i)
    .filter((i) => champions[i].cost <= opts.maxCost && !seed.includes(i))

  // Recherche principale + une recherche "ancrée" sur chaque trait à plusieurs paliers.
  // Ça évite d'obtenir cinq variantes de la même compo.
  const finals = new Map<string, number[]>()
  const collect = (teams: number[][]): void => {
    for (const t of teams) finals.set(t.join(','), t)
  }

  collect(beamSearch(pool, seed, baseCtx, BEAM_MAIN))
  for (let anchor = 0; anchor < TRAIT_COUNT; anchor++) {
    if (breakpoints[anchor].length < 2) continue
    const ctx: Context = {
      ...baseCtx,
      weights: baseCtx.weights.map((w, i) => (i === anchor ? w * ANCHOR_WEIGHT : w))
    }
    collect(beamSearch(pool, seed, ctx, BEAM_ANCHOR))
  }

  // Classement final avec le score "neutre", en écartant les quasi-doublons
  const scored = [...finals.values()]
    .map((team) => ({ team, score: scoreTeam(team, baseCtx) }))
    .sort((a, b) => b.score - a.score)

  const freePart = (team: number[]): number[] => team.filter((x) => !seed.includes(x))
  const picked: { team: number[]; score: number }[] = []
  for (const candidate of scored) {
    const free = freePart(candidate.team)
    const tooSimilar = picked.some((p) => {
      const shared = freePart(p.team).filter((x) => free.includes(x)).length
      return shared / Math.max(1, free.length) > 0.7
    })
    if (!tooSimilar) picked.push(candidate)
    if (picked.length >= limit) break
  }

  return picked.map((p) => describe(p.team, baseCtx, p.score))
}