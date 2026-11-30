import metaData from '../data/meta.json'
import { data } from './champions'
import type { Champion, Role } from './types'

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

export interface MetaMatch {
  name: string
  tier?: string
  present: number
  total: number
  carryPresent: boolean
}

export interface Suggestion {
  champions: Champion[]
  traits: SuggestedTrait[]
  emblemHolders: EmblemHolder[]
  roles: Record<Role, number>
  metaMatches: MetaMatch[]
  mainTrait: string
  score: number
}

// ======================= Réglages du score =======================
const TRAIT_BASE = 10 // valeur d'un trait à son palier maximum
const DEPTH_EXP = 1.2 // >1 : les hauts paliers valent proportionnellement plus
const SINGLE_FACTOR = 0.5 // les traits à un seul palier valent moins
const PARTIAL = 0.5 // crédit pour un palier à moitié atteint (boussole de la recherche)
const FOCUS_WEIGHT = 1.4 // multiplicateur des traits demandés (emblèmes / augments)
const ANCHOR_WEIGHT = 1.6 // multiplicateur temporaire pour explorer des compos variées
const COST_PENALTY = 0.2 // léger avantage aux champions peu chers
const BALANCE_HARD = 5 // par place manquante qu'on ne pourra plus combler (tank, distance...)
const BALANCE_EXCESS = 3 // par unité en trop dans la ligne de front ou à distance
const META_DEFAULT_BONUS = 8
const EMBLEM_FIT = 1.4 // bonus méta x1.4 si tu possèdes l'emblème utilisé par la compo
const EMBLEM_MISS = 0.4 // bonus méta x0.4 si la compo exige un emblème que tu n'as pas
const BEAM_MAIN = 60
const BEAM_ANCHOR = 15
const BEAM_META = 8

// ======================= Préparation des données =======================
const champions = data.champions
const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')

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
const roleOf: Role[] = champions.map((c) => c.role ?? 'fighter')
const HAS_ROLES = champions.some((c) => c.role) // sinon l'équilibrage est désactivé

const TRAIT_COUNT = traitNames.length
const traitByNorm = new Map(traitNames.map((n, i) => [norm(n), i]))
const buffer = new Int16Array(TRAIT_COUNT) // réutilisé à chaque calcul pour aller vite
const mark = new Uint8Array(champions.length) // idem : présence d'un champion dans l'équipe

// ---------- Compos méta ----------
interface RawMetaComp {
  name: string
  tier?: string
  core: string[]
  carry?: string
  bonus?: number
  emblems?: string[]
  needsEmblem?: boolean
  enabled?: boolean
}
interface MetaComp {
  name: string
  tier?: string
  core: number[] // le carry en premier
  carry?: number
  bonus: number
  emblems: number[] // traits des emblèmes utilisés par la compo
  needsEmblem: boolean
}

const championByName = new Map(champions.map((c, i) => [norm(c.name), i]))
const metaComps: MetaComp[] = []
for (const m of (metaData as unknown as { comps?: RawMetaComp[] }).comps ?? []) {
  if (m.enabled === false) continue

  const resolved = m.core.map((name) => championByName.get(norm(name)))
  const unknown = m.core.filter((_, i) => resolved[i] === undefined)
  if (unknown.length > 0) {
    console.warn(`[meta.json] "${m.name}" : champion(s) inconnu(s) : ${unknown.join(', ')}`)
  }
  const core = resolved.filter((x): x is number => x !== undefined)
  const carry = m.carry ? championByName.get(norm(m.carry)) : undefined
  if (carry !== undefined && !core.includes(carry)) core.push(carry)
  if (core.length < 2) continue

  const emblems = (m.emblems ?? []).flatMap((name) => {
    const id = traitByNorm.get(norm(name))
    if (id === undefined) {
      console.warn(`[meta.json] "${m.name}" : emblème inconnu : ${name}`)
      return []
    }
    return [id]
  })

  metaComps.push({
    name: m.name,
    tier: m.tier,
    core: carry !== undefined ? [carry, ...core.filter((x) => x !== carry)] : core,
    carry,
    bonus: m.bonus ?? META_DEFAULT_BONUS,
    emblems,
    needsEmblem: m.needsEmblem === true && emblems.length > 0
  })
}

interface Context {
  size: number
  emblemCount: number[] // nombre d'emblèmes par trait
  emblemTraits: number[] // traits ayant au moins un emblème
  bonusTraits: number[]
  focus: Set<number>
  weights: number[]
  targets: Targets
}

// ======================= Score : traits =======================
// Seul le plus haut palier atteint compte, normalisé par le nombre de paliers du trait.
function traitValue(count: number, bps: number[]): number {
  if (bps.length === 0) return 0
  const level = (i: number): number =>
    Math.pow((i + 1) / bps.length, DEPTH_EXP) * (bps.length === 1 ? SINGLE_FACTOR : 1)

  let reached = -1
  for (let i = 0; i < bps.length; i++) if (count >= bps[i]) reached = i

  const current = reached >= 0 ? level(reached) : 0
  const next = bps[reached + 1]
  let partial = 0
  if (next !== undefined) {
    const prev = reached >= 0 ? bps[reached] : 0
    partial = (level(reached + 1) - current) * PARTIAL * ((count - prev) / (next - prev))
  }
  return TRAIT_BASE * (current + partial)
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

// ======================= Score : équilibre des rôles =======================
interface Targets {
  minTanks: number
  minFront: number // tanks + mêlée
  maxFront: number
  minRanged: number
  maxRanged: number
}

function targetsFor(size: number): Targets {
  return {
    minTanks: Math.max(1, Math.min(3, Math.round(size * 0.2))),
    minFront: Math.round(size * 0.4),
    maxFront: Math.round(size * 0.6),
    minRanged: Math.max(2, Math.round(size * 0.3)),
    maxRanged: Math.round(size * 0.55)
  }
}

function balancePenalty(team: number[], size: number, tg: Targets): number {
  if (!HAS_ROLES) return 0
  let tanks = 0
  let front = 0
  let ranged = 0
  for (const ci of team) {
    if (roleOf[ci] === 'ranged') ranged++
    else {
      front++
      if (roleOf[ci] === 'tank') tanks++
    }
  }

  // Pendant la construction, un manque ne coûte que s'il ne pourra plus être comblé
  const remaining = size - team.length
  const need =
    Math.max(Math.max(0, tg.minFront - front), Math.max(0, tg.minTanks - tanks)) +
    Math.max(0, tg.minRanged - ranged)

  return (
    Math.max(0, need - remaining) * BALANCE_HARD +
    Math.max(0, front - tg.maxFront) * BALANCE_EXCESS +
    Math.max(0, ranged - tg.maxRanged) * BALANCE_EXCESS
  )
}

// ======================= Score : compos méta =======================
function metaBonus(team: number[], ctx: Context): number {
  if (metaComps.length === 0) return 0
  for (const ci of team) mark[ci] = 1

  let total = 0
  for (const m of metaComps) {
    let present = 0
    for (const ci of m.core) present += mark[ci]
    if (present === 0) continue

    const ratio = present / m.core.length
    let factor = m.carry === undefined || mark[m.carry] === 1 ? 1 : 0.5

    if (m.emblems.length > 0) {
      let hasAll = true
      for (const t of m.emblems) if (ctx.emblemCount[t] === 0) hasAll = false
      if (hasAll) factor *= EMBLEM_FIT
      else if (m.needsEmblem) factor *= EMBLEM_MISS
    }
    total += m.bonus * ratio * ratio * factor
  }

  for (const ci of team) mark[ci] = 0
  return total
}

function metaMatchesFor(team: number[]): MetaMatch[] {
  return metaComps
    .map((m) => ({
      name: m.name,
      tier: m.tier,
      present: m.core.filter((ci) => team.includes(ci)).length,
      total: m.core.length,
      carryPresent: m.carry === undefined || team.includes(m.carry)
    }))
    .filter((m) => m.present / m.total >= 0.6)
    .sort((a, b) => b.present / b.total - a.present / a.total)
    .slice(0, 2)
}

// ======================= Score total =======================
function scoreTeam(team: number[], ctx: Context): number {
  fillCounts(team, ctx)
  let total = 0
  for (let t = 0; t < TRAIT_COUNT; t++) {
    if (buffer[t] > 0) total += traitValue(buffer[t], breakpoints[t]) * ctx.weights[t]
  }
  for (const ci of team) total -= COST_PENALTY * champions[ci].cost
  total -= balancePenalty(team, ctx.size, ctx.targets)
  total += metaBonus(team, ctx)
  return total
}

// Trait dominant de l'équipe, utilisé pour varier les suggestions.
// Les traits que tu as demandés (emblèmes, augments) sont ignorés : sinon toutes
// les compos auraient le même trait dominant et une seule serait proposée.
function mainTraitOf(team: number[], ctx: Context): number {
  fillCounts(team, ctx)
  let best = -1
  let bestValue = -1
  let bestFocus = -1
  let bestFocusValue = -1
  for (let t = 0; t < TRAIT_COUNT; t++) {
    if (buffer[t] === 0) continue
    const value = traitValue(buffer[t], breakpoints[t])
    if (ctx.focus.has(t)) {
      if (value > bestFocusValue) {
        bestFocusValue = value
        bestFocus = t
      }
    } else if (value > bestValue) {
      bestValue = value
      best = t
    }
  }
  return best >= 0 ? best : bestFocus
}

// ======================= Recherche =======================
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

  const roles: Record<Role, number> = { tank: 0, fighter: 0, ranged: 0 }
  for (const ci of team) roles[roleOf[ci]]++

  const sorted = [...team].sort(
    (a, b) =>
      champions[a].cost - champions[b].cost || champions[a].name.localeCompare(champions[b].name)
  )
  const main = mainTraitOf(team, ctx)

  return {
    champions: sorted.map((ci) => champions[ci]),
    traits,
    emblemHolders: assignHolders(team, ctx),
    roles,
    metaMatches: metaMatchesFor(team),
    mainTrait: main >= 0 ? traitNames[main] : '',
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
    weights: traitNames.map((_, i) => (focus.has(i) ? FOCUS_WEIGHT : 1)),
    targets: targetsFor(size)
  }

  const seed = opts.lockedIds
    .map((id) => championIndex.get(id))
    .filter((i): i is number => i !== undefined)
    .slice(0, size)
  const pool = champions
    .map((_, i) => i)
    .filter((i) => champions[i].cost <= opts.maxCost && !seed.includes(i))
  const poolSet = new Set(pool)

  const finals = new Map<string, number[]>()
  const collect = (teams: number[][]): void => {
    for (const t of teams) finals.set(t.join(','), t)
  }

  // 1. Recherche principale
  collect(beamSearch(pool, [...seed].sort((a, b) => a - b), baseCtx, BEAM_MAIN))

  // 2. Une recherche "ancrée" sur chaque trait à plusieurs paliers
  for (let anchor = 0; anchor < TRAIT_COUNT; anchor++) {
    if (breakpoints[anchor].length < 2) continue
    const ctx: Context = {
      ...baseCtx,
      weights: baseCtx.weights.map((w, i) => (i === anchor ? w * ANCHOR_WEIGHT : w))
    }
    collect(beamSearch(pool, [...seed].sort((a, b) => a - b), ctx, BEAM_ANCHOR))
  }

  // 3. Chaque compo méta est reprise telle quelle (carry d'abord), adaptée au niveau et
  //    au coût maximum, puis complétée par la recherche si elle est plus petite que l'équipe.
  for (const m of metaComps) {
    const start = [...seed]
    for (const ci of m.core) {
      if (start.length >= size) break
      if (poolSet.has(ci)) start.push(ci)
    }
    if (start.length - seed.length < 3) continue
    collect(beamSearch(pool, start.sort((a, b) => a - b), baseCtx, BEAM_META))
  }

  // Classement final avec le score "neutre"
  const scored = [...finals.values()]
    .map((team) => ({
      team,
      score: scoreTeam(team, baseCtx),
      main: mainTraitOf(team, baseCtx)
    }))
    .sort((a, b) => b.score - a.score)

  const freePart = (team: number[]): number[] => team.filter((x) => !seed.includes(x))
  const tooSimilar = (team: number[], picked: typeof scored): boolean => {
    const free = freePart(team)
    return picked.some((p) => {
      const shared = freePart(p.team).filter((x) => free.includes(x)).length
      return shared / Math.max(1, free.length) > 0.7
    })
  }

  // Passe 1 : une seule compo par trait dominant. Passe 2 : on complète si besoin.
  const picked: typeof scored = []
  const usedMain = new Set<number>()
  for (const cand of scored) {
    if (picked.length >= limit) break
    if (usedMain.has(cand.main) || tooSimilar(cand.team, picked)) continue
    picked.push(cand)
    usedMain.add(cand.main)
  }
  for (const cand of scored) {
    if (picked.length >= limit) break
    if (picked.includes(cand) || tooSimilar(cand.team, picked)) continue
    picked.push(cand)
  }
  picked.sort((a, b) => b.score - a.score)

  return picked.map((p) => describe(p.team, baseCtx, p.score))
}