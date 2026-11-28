import { writeFile, mkdir } from 'node:fs/promises'

const SET_NUMBER = Number(process.argv[2] ?? 18)
const DATA_URL = 'https://raw.communitydragon.org/latest/cdragon/tft/en_us.json'
const ASSET_BASE = 'https://raw.communitydragon.org/latest/game/'
const ICON_DIR = 'src/renderer/src/assets/champions'
const DATA_DIR = 'src/renderer/src/data'

const raw = await (await fetch(DATA_URL)).json()
const set =
  raw.sets?.[SET_NUMBER] ?? raw.setData?.find((s) => s.number === SET_NUMBER)

if (!set) {
  console.error('Set introuvable. Sets disponibles :', Object.keys(raw.sets ?? {}))
  process.exit(1)
}

const toUrl = (path) =>
  ASSET_BASE + path.toLowerCase().replace(/\.(tex|dds)$/, '.png')

const seen = new Set()
const champions = []
for (const c of set.champions) {
  const traits = (c.traits ?? []).map((t) => (typeof t === 'string' ? t : t.name))
  if (traits.length === 0 || c.cost < 1 || seen.has(c.apiName)) continue
  seen.add(c.apiName)
  champions.push({
    id: c.apiName,
    name: c.name,
    cost: c.cost,
    traits,
    iconPath: c.squareIcon ?? c.tileIcon ?? c.icon ?? null
  })
}
champions.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name))

await mkdir(ICON_DIR, { recursive: true })
await mkdir(DATA_DIR, { recursive: true })

let missing = 0
await Promise.all(
  champions.map(async (c) => {
    if (!c.iconPath) return missing++
    try {
      const res = await fetch(toUrl(c.iconPath))
      if (!res.ok) throw new Error(String(res.status))
      await writeFile(`${ICON_DIR}/${c.id}.png`, Buffer.from(await res.arrayBuffer()))
    } catch {
      missing++
    }
  })
)

const traits = (set.traits ?? []).map((t) => ({
  name: t.name,
  breakpoints: (t.effects ?? []).map((e) => e.minUnits)
}))

const output = champions.map(({ iconPath, ...rest }) => rest)
await writeFile(`${DATA_DIR}/set.json`, JSON.stringify({ champions: output, traits }, null, 2))

console.log(`Set ${SET_NUMBER} : ${output.length} champions, ${traits.length} traits`)
console.log(`Icônes manquantes : ${missing}`)