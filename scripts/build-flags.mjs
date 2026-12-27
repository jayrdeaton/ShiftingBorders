// Builds data/flags.json: the flags of the states and peoples in data/facts.json and data/state-facts.json, for the drawer, each with
// the years it flew as far as Wikidata (CC0) knows them. The pictures are Wikimedia Commons', and only those in the public domain,
// CC0 or otherwise free for any use, which ask for no credit. Answers and pictures are kept in .facts; delete it to ask again. Run after build-facts.mjs.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const KEPT = join(ROOT, '.facts')
const PICTURES = join(KEPT, 'flags')
const HEADERS = { 'user-agent': 'map-data-build/1.0' }
// Commons makes its small pictures in a few widths, of which this is the one for a flag 40 points wide.
const WIDTH = 120
const FREE = /^(public domain|cc0|cc-?zero|pd\b|copyrighted free use$)/i
// A flag with no date of its own, of a state or a people that's still here and began before this, is taken to be of this year on.
// Most such are a people's or a province's, first flown long after its first outline.
const MODERN = 1950
// And of one that has ended, to be of no more than its last years, as the picture is mostly of its last flag.
const LAST_YEARS = 100
mkdirSync(PICTURES, { recursive: true })

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
async function get(url, init) {
  for (let tries = 0; ; tries++) {
    const response = await fetch(url, { ...init, headers: { ...HEADERS, ...init?.headers } })
    if (response.ok) return response
    if (response.status === 404) return null
    if (tries === 6) throw new Error(`${response.status} from ${new URL(url).host}`)
    await wait((Number(response.headers.get('retry-after') ?? 5) + 1) * 1000)
  }
}
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))
const readKept = (name) => (existsSync(join(KEPT, name)) ? JSON.parse(readFileSync(join(KEPT, name), 'utf8')) : {})
const keep = (name, value) => writeFileSync(join(KEPT, name), JSON.stringify(value))
const factsOf = (name) => JSON.parse(readFileSync(join(ROOT, 'data', name), 'utf8')).facts

const facts = { ...factsOf('state-facts.json'), ...factsOf('facts.json') }
const claims = readKept('flag-claims.json')
const asked = Object.keys(facts).filter((id) => claims[id] === undefined)
for (const part of chunks(asked, 800)) {
  const items = `VALUES ?item { ${part.map((id) => `wd:${id}`).join(' ')} }`
  const ask = async (query) => (await (await get('https://query.wikidata.org/sparql', { method: 'POST', headers: { accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query }) })).json()).results.bindings
  const [flags, first] = await Promise.all([
    ask(`SELECT ?item ?flag ?from ?to ?rank WHERE { ${items} ?item p:P41 ?s. ?s ps:P41 ?flag; wikibase:rank ?rank. OPTIONAL { ?s pq:P580 ?from } OPTIONAL { ?s pq:P582 ?to } }`),
    // The flag's own item, which may say when it was adopted.
    ask(`SELECT ?item (MAX(?on) AS ?first) WHERE { ${items} ?item wdt:P163 ?flag. ?flag wdt:P571 ?on } GROUP BY ?item`)
  ])
  const idOf = ({ item }) => item.value.split('/').at(-1)
  const year = (value) => (value && /^-?\d+-/.test(value.value) ? Number(/^(-?\d+)-/.exec(value.value)[1]) : null)
  for (const id of part) claims[id] = { flags: [] }
  for (const one of flags) {
    if (one.rank.value.endsWith('DeprecatedRank')) continue
    claims[idOf(one)].flags.push({ file: decodeURIComponent(one.flag.value.split('/').at(-1)), from: year(one.from), to: year(one.to), best: one.rank.value.endsWith('PreferredRank') })
  }
  for (const one of first) claims[idOf(one)].first = year(one.first)
}
keep('flag-claims.json', claims)

const pictures = readKept('flag-pictures.json')
const wanted = [...new Set(Object.keys(facts).flatMap((id) => claims[id].flags.map(({ file }) => file)))]
for (const part of chunks(
  wanted.filter((file) => pictures[file] === undefined),
  50
)) {
  const body = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: String(WIDTH), iiextmetadatafilter: 'LicenseShortName', titles: part.map((file) => `File:${file}`).join('|') })
  const { query } = await (await get('https://commons.wikimedia.org/w/api.php', { method: 'POST', body })).json()
  const named = new Map((query.normalized ?? []).map(({ from, to }) => [from, to]))
  const pages = new Map(query.pages.map((page) => [page.title, page.imageinfo?.[0]]))
  for (const file of part) {
    const info = pages.get(named.get(`File:${file}`) ?? `File:${file}`)
    pictures[file] = info?.thumburl ? { url: info.thumburl.split('?')[0], license: info.extmetadata?.LicenseShortName?.value ?? '' } : null
  }
  keep('flag-pictures.json', pictures)
}

const free = wanted.filter((file) => pictures[file] && FREE.test(pictures[file].license))
const pathOf = (file) => join(PICTURES, createHash('sha1').update(file).digest('hex'))
const missing = free.filter((file) => !existsSync(`${pathOf(file)}.webp`))
let done = 0
const fetchNext = async () => {
  for (let file = missing.pop(); file; file = missing.pop()) {
    const response = await get(pictures[file].url)
    if (response) {
      writeFileSync(pathOf(file), Buffer.from(await response.arrayBuffer()))
      try {
        execFileSync('cwebp', ['-quiet', '-q', '80', '-m', '6', '-resize', String(WIDTH), '0', pathOf(file), '-o', `${pathOf(file)}.webp`])
      } catch {
        console.log(`Couldn't read ${file}`)
      }
    }
    if (++done % 100 === 0) console.log(`${done} pictures, ${missing.length} to go`)
  }
}
await Promise.all([fetchNext(), fetchNext(), fetchNext()])

// The years in a picture's own name, such as "Flag of Suriname (1959-1975).svg".
function yearsIn(file) {
  const [from, to] = [...file.matchAll(/(?<!\d)(1[0-9]\d\d|20[0-2]\d)(?!\d)/g)].map(([year]) => Number(year))
  if (from === undefined) return null
  if (to !== undefined && to >= from) return { from, to }
  return /(until|to|before|[-\u2013]) ?\d{4}\)/i.test(file) ? { from: null, to: from } : { from, to: null }
}
const isDated = ({ from, to }) => from !== null || to !== null
// When a picture was adopted, from whichever state says so first: a colony's is often its ruler's.
const adopted = new Map()
const noteFirst = (file, year) => adopted.set(file, Math.min(year, adopted.get(file) ?? Infinity))
for (const { flags: all, first } of Object.values(claims)) {
  const plain = all.filter((one) => !isDated(one))
  if (plain.length === 1 && first) noteFirst(plain[0].file, first)
  for (const { file, from } of all) if (from !== null) noteFirst(file, from)
}

// [picture, from, to], in years, null where there's no end to it.
const images = []
const indexOf = new Map()
const flags = {}
for (const [id, { began, ended }] of Object.entries(facts)) {
  const { flags: all, first } = claims[id]
  const dated = all.filter(isDated)
  const plain = all.filter((one) => !isDated(one))
  const named = plain.flatMap(({ file }) => (yearsIn(file) ? [{ file, ...yearsIn(file) }] : []))
  const unnamed = plain.filter(({ file }) => !yearsIn(file))
  const one = unnamed.find(({ best }) => best) ?? unnamed[0]
  // After the ones with dates, or from when it was adopted, or else as far back as it's likely to be right.
  const known = one && (first ?? adopted.get(one.file))
  const guess = ended !== undefined ? ended - LAST_YEARS : began >= MODERN ? -Infinity : MODERN
  const from = Math.max(...dated.map(({ to }) => to ?? Infinity), known ?? (dated.length ? -Infinity : guess))
  const list = [...dated, ...named, ...(one && from < Infinity ? [{ file: one.file, from: from === -Infinity ? null : from, to: null }] : [])]
  const kept = list.flatMap(({ file, from, to }) => {
    if (!free.includes(file) || !existsSync(`${pathOf(file)}.webp`)) return []
    if (!indexOf.has(file)) indexOf.set(file, images.push(readFileSync(`${pathOf(file)}.webp`).toString('base64')) - 1)
    return [[indexOf.get(file), from, to]]
  })
  if (kept.length) flags[id] = kept
}
writeFileSync(join(ROOT, 'data/flags.json'), JSON.stringify({ flags, images }))
const count = (name) => Object.keys(factsOf(name)).filter((id) => flags[id]).length
console.log(`${wanted.length} flags, ${free.length} free, ${images.length} written, ${(images.join('').length / 1e6).toFixed(1)} MB, for ${count('facts.json')} countries and ${count('state-facts.json')} states`)
