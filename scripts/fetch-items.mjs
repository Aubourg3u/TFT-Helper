import { readFile, writeFile, mkdir } from 'node:fs/promises'

const SET_NUMBER = Number(process.argv[2] ?? 18)
const STRICT = process.argv.includes('strict') // n'accepte que les identifiants TFT18_...

const DATA_URL = 'https://raw.communitydragon.org/latest/cdragon/tft/en_us.json'
const ASSET_BASE = 'https://raw.communitydragon.org/latest/game/'
const ICON_DIR = 'src/renderer/src/assets/items'
const DATA_DIR = 'src/renderer/src/data'

const toUrl = (path) => ASSET_BASE + path.toLowerCase().replace(/\.(tex|dds)$/, '.png')
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

// Numéro de set d'un identifiant : "TFT18_Item_X" -> 18. "TFT_Item_X" (objets de base) -> 0
const setOf = (apiName) => {
  const m = apiName.match(/^TFT(\d+)_/)
  return m ? Number(m[1]) : 0
}

const raw = await (await fetch(DATA_URL)).json()
const setData = JSON.parse(await readFile(`${DATA_DIR}/set.json`, 'utf8'))
const traitByNorm = new Map(setData.traits.map((t) => [norm(t.name), t.name]))
const allItems = raw.items ?? []
const byApi = new Map(allItems.map((i) => [i.apiName, i]))

const EXCLUDED = /Radiant|Artifact|Ornn|Debug|Grant|MarketOffering/i
const usable = allItems.filter(
  (i) => i.apiName && i.name && !EXCLUDED.test(i.apiName) && setOf(i.apiName) <= SET_NUMBER
)

// ---------- Emblèmes ----------
const isEmblem = (i) => /Emblem/i.test(i.apiName) || /Emblem$/i.test(i.name)

const findTrait = (i) => {
  const fromName = traitByNorm.get(norm(i.name.replace(/\s*Emblem$/i, '')))
  if (fromName) return fromName
  for (const t of i.associatedTraits ?? []) {
    const found = traitByNorm.get(norm(String(t).replace(/^TFT\d+_/, '')))
    if (found) return found
  }
  return null
}

const emblemByTrait = new Map()
for (const i of usable.filter(isEmblem)) {
  if (STRICT && setOf(i.apiName) !== SET_NUMBER) continue
  const trait = findTrait(i)
  if (!trait) continue
  const prev = emblemByTrait.get(trait)
  // On garde la définition la plus proche du set voulu
  if (!prev || setOf(i.apiName) > setOf(prev.item.apiName)) {
    emblemByTrait.set(trait, { item: i, trait })
  }
}
const emblems = [...emblemByTrait.values()]

// ---------- Objets complets (hors emblèmes) ----------
const completedByName = new Map()
for (const i of usable) {
  if (isEmblem(i)) continue
  if (!/^(TFT_Item_|TFT18_)/.test(i.apiName)) continue
  if (!Array.isArray(i.composition) || i.composition.length !== 2) continue
  completedByName.set(i.name, i)
}
const completed = [...completedByName.values()]

// ---------- Composants ----------
const componentIds = new Set(
  [...completed, ...emblems.map((e) => e.item)].flatMap((i) => i.composition ?? [])
)
const components = [...componentIds].map((id) => byApi.get(id)).filter(Boolean)

const items = [
  ...components.map((i) => ({ id: i.apiName, name: i.name, kind: 'component', icon: i.icon })),
  ...completed.map((i) => ({
    id: i.apiName,
    name: i.name,
    kind: 'completed',
    components: i.composition,
    icon: i.icon
  })),
  ...emblems.map(({ item, trait }) => ({
    id: item.apiName,
    name: item.name,
    kind: 'emblem',
    trait,
    components: item.composition ?? [],
    icon: item.icon
  }))
]

await mkdir(ICON_DIR, { recursive: true })
await mkdir(DATA_DIR, { recursive: true })

let missing = 0
await Promise.all(
  items.map(async (it) => {
    if (!it.icon) return missing++
    try {
      const res = await fetch(toUrl(it.icon))
      if (!res.ok) throw new Error(String(res.status))
      await writeFile(`${ICON_DIR}/${it.id}.png`, Buffer.from(await res.arrayBuffer()))
    } catch {
      missing++
    }
  })
)

const output = items.map(({ icon, ...rest }) => rest)
await writeFile(`${DATA_DIR}/items.json`, JSON.stringify({ items: output }, null, 2))

console.log(
  `${components.length} composants, ${completed.length} objets complets, ${emblems.length} emblèmes` +
    (STRICT ? ' (mode strict)' : '')
)
console.log(`Icônes manquantes : ${missing}`)
console.log('\nEmblèmes retenus :')
for (const { item, trait } of emblems.sort((a, b) => a.trait.localeCompare(b.trait))) {
  console.log(`  ${trait.padEnd(16)} ${item.apiName}`)
}