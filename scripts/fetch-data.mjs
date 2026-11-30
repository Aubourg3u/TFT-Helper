import { writeFile, mkdir, readFile, access } from 'node:fs/promises'

const SET_NUMBER = Number(process.argv[2] ?? 18)
const DATA_URL = 'https://raw.communitydragon.org/latest/cdragon/tft/en_us.json'
const ASSET_BASE = 'https://raw.communitydragon.org/latest/game/'
const ICON_DIR = 'src/renderer/src/assets/champions'
const DATA_DIR = 'src/renderer/src/data'

const exists = (path) =>
  access(path).then(
    () => true,
    () => false
  )
const toUrl = (path) => ASSET_BASE + path.toLowerCase().replace(/\.(tex|dds)$/, '.png')

const raw = await (await fetch(DATA_URL)).json()
const set = raw.sets?.[SET_NUMBER] ?? raw.setData?.find((s) => s.number === SET_NUMBER)

if (!set) {
  console.error('Set introuvable. Sets disponibles :', Object.keys(raw.sets ?? {}))
  process.exit(1)
}

// ---------- Champions ----------
const seen = new Set()
const base = []
for (const c of set.champions) {
  const traits = (c.traits ?? []).map((t) => (typeof t === 'string' ? t : t.name))
  if (traits.length === 0 || c.cost < 1 || seen.has(c.apiName)) continue
  seen.add(c.apiName)
  base.push({
    id: c.apiName,
    name: c.name,
    cost: c.cost,
    traits,
    iconPath: c.squareIcon ?? c.tileIcon ?? c.icon ?? null,
    rawRole: c.role ?? null,
    range: c.stats?.range ?? null,
    armor: c.stats?.armor ?? 0,
    mr: c.stats?.magicResist ?? 0
  })
}

// ---------- Rôles ----------
// Corrections manuelles optionnelles : { "NomDuChampion": "tank" | "fighter" | "ranged" }
let overrides = {}
try {
  overrides = JSON.parse(await readFile('scripts/role-overrides.json', 'utf8'))
} catch {
  // pas de fichier de corrections : normal
}

// Pour départager tanks et bruisers, on compare la résistance à la médiane des unités de mêlée
const meleeDefenses = base
  .filter((c) => (c.range ?? 1) < 2)
  .map((c) => c.armor + c.mr)
  .sort((a, b) => a - b)
const median = meleeDefenses.length ? meleeDefenses[Math.floor(meleeDefenses.length / 2)] : 0

function classify(c) {
  const role = String(c.rawRole ?? '')
  if (c.range != null) {
    if (c.range >= 2) return 'ranged'
  } else if (/caster|marksman|mage/i.test(role)) {
    return 'ranged'
  }
  if (/tank/i.test(role)) return 'tank'
  if (/fighter|reaper|assassin|bruiser|specialist/i.test(role)) return 'fighter'
  return c.armor + c.mr > median * 1.15 ? 'tank' : 'fighter'
}

const champions = base
  .map((c) => {
    const forced = overrides[c.name]
    const role = ['tank', 'fighter', 'ranged'].includes(forced) ? forced : classify(c)
    return { ...c, role }
  })
  .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name))

// ---------- Icônes (ignore celles déjà téléchargées) ----------
await mkdir(ICON_DIR, { recursive: true })
await mkdir(DATA_DIR, { recursive: true })

let missing = 0
await Promise.all(
  champions.map(async (c) => {
    const file = `${ICON_DIR}/${c.id}.png`
    if (await exists(file)) return
    if (!c.iconPath) return missing++
    try {
      const res = await fetch(toUrl(c.iconPath))
      if (!res.ok) throw new Error(String(res.status))
      await writeFile(file, Buffer.from(await res.arrayBuffer()))
    } catch {
      missing++
    }
  })
)

// ---------- Traits ----------
const traits = (set.traits ?? []).map((t) => ({
  name: t.name,
  breakpoints: (t.effects ?? []).map((e) => e.minUnits)
}))

const output = champions.map(({ id, name, cost, traits, role }) => ({ id, name, cost, traits, role }))
await writeFile(`${DATA_DIR}/set.json`, JSON.stringify({ champions: output, traits }, null, 2))

// ---------- Compte rendu ----------
console.log(`Set ${SET_NUMBER} : ${output.length} champions, ${traits.length} traits`)
console.log(`Icônes manquantes : ${missing}`)
console.log(
  `Données disponibles : rôle brut ${champions.filter((c) => c.rawRole).length}/${champions.length}, ` +
    `portée ${champions.filter((c) => c.range != null).length}/${champions.length}`
)
for (const role of ['tank', 'fighter', 'ranged']) {
  const names = champions.filter((c) => c.role === role).map((c) => c.name)
  console.log(`\n${role} (${names.length}) : ${names.join(', ')}`)
}