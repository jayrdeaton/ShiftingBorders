// Builds data/flags.json: the flags of the states and peoples in data/facts.json and data/state-facts.json, for the drawer, each with
// the years it flew as far as Wikidata (CC0) knows them. The pictures are Wikimedia Commons'. Those in the public
// domain, CC0 or otherwise free for any use ask for no credit, and each of the others allowed here is written with its own, which the
// drawer shows under it. Answers and pictures are kept in .facts; delete it to ask again. Run after build-facts.mjs.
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
// Free too, for a credit: any use and any change is allowed, so not the ones that say NC or ND.
const CREDITED = /^(cc by(-sa)? \d|attribution$|south korea-gov$|ogl)/i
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

const isUsed = (file) => pictures[file] && (FREE.test(pictures[file].license) || CREDITED.test(pictures[file].license))
const free = wanted.filter(isUsed)

// Who made each of the ones that need a credit, as its page has it: a line of HTML, with more round the name than the name.
const makers = readKept('flag-makers.json')
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }
const textOf = (html = '') =>
  html
    .replace(/<style.*?<\/style>|<[^>]+>/gs, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&(\w+);/g, (all, name) => ENTITIES[name] ?? all)
    .replace(/\s+/g, ' ')
    .trim()
// Those whose page says it in a way no rule reads, each from what it says.
const MAKERS = {
  'Bandera de la Provincia del Chaco.svg': 'Mario Gadotti, Lu1g1-ktupq',
  'Bandera de la Provincia del Chubut.svg': 'Roxana Vanesa Jones, Government of Chubut',
  'Die greue van Cleue ende vander Marck.svg': 'Claes Heynenzoon, Arch',
  'Drapeau de la province de Bretagne (1532).svg': 'GwenofGwened',
  'Flag of Afghanistan (2001–2002).svg': 'Orange Tuesday, Saul ip, MS05L',
  'Flag of Burma 1943.svg': 'Jaume Ollé, Rannpháirtí anaithnid',
  'Flag of Koritsa.svg': 'Titimaster',
  'Flag of Kujalleq Municipality, Greenland.svg': 'Flagvisioner, Domaleixo, Algkalv',
  'Flag of NWFP.svg': 'MS05L, Pahari Sahib',
  'Flag of Punjab.svg': 'MS05L, Jolle',
  'Flag of Sikkim (1967-1975).svg': 'Nichalp, Goran_tek-en, AnonMoos',
  'Flag of Spain (1785–1873, 1875–1931).svg': 'Ignaciogavira, HansenBCN, SanchoPanzaXXI',
  'Flag of the Armenian Soviet Socialist Republic (1922).svg': 'Pacha Tchernof, Crzycheetah, Hugh Jass',
  'Free Territory Trieste Flag.svg': 'Kuemmjen, Arlon Stok',
  'Königsbanner 14Jh.svg': 'Carnby, Ronald Preuss',
  'Medici Flag of Tuscany.png': 'Thomas Gun',
  'Army Colours of Luxembourg (Obverse).svg': 'Proof02',
  'Banner of the Electorate of Mainz.svg': 'Sodacan, Daverdis',
  'Taungoo Imperial Flag.jpg': '193550014@N07 on Flickr'
}
const UNNAMED = 'Wikimedia Commons contributors'
function makerOf(html, user) {
  const name = textOf(html)
    .replace(/^No machine-readable author provided\. (.+?) assumed.*$/, '$1')
    .replace(/ ?\( ?talk( · contribs)? ?\)/gi, '')
    .replace(/ ?i ?The source code of this SVG.*| ?This (W3C|vector|picture|image has been).*| ?See sourced files?.*/, '')
    .replace(/^(I, |User:|Drawing created by |Drawn by |Made and uploaded by |Vectored by |First author )/i, '')
    .replace(/^(The )?original uploader was /i, '')
    .replace(/ (at|on) (the )?(\w+[ -](language )?Wikipedia|\w+\.wikipedia)$/i, '')
    .replace(/ ?derivative work: ?/gi, ', ')
    .replace(/(File:)?[^\s,]+\.(svg|png|gif|jpe?g) ?: ?/gi, '')
    .replace(/\. Base: File:.*$/, '')
    .replace(/ ([,;.)])/g, '$1')
    .replace(/\( /g, '(')
    .replace(/^[\s,;.]+|[\s,;.]+$/g, '')
    .replace(/^([^,]+), \1$/, '$1')
  if (/^own work based/i.test(name)) return user
  return /^$|^unknown author|^see |https?:|elements that have been/i.test(name) || name.length > 90 ? null : name
}
for (const part of chunks(
  wanted.filter((file) => isUsed(file) && !FREE.test(pictures[file].license) && makers[file] === undefined),
  50
)) {
  const body = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'user|extmetadata', iiextmetadatafilter: 'Artist|Attribution|LicenseUrl', titles: part.map((file) => `File:${file}`).join('|') })
  const { query } = await (await get('https://commons.wikimedia.org/w/api.php', { method: 'POST', body })).json()
  const named = new Map((query.normalized ?? []).map(({ from, to }) => [from, to]))
  const pages = new Map(query.pages.map((page) => [page.title, page.imageinfo?.[0]]))
  for (const file of part) {
    const { user, extmetadata } = pages.get(named.get(`File:${file}`) ?? `File:${file}`)
    makers[file] = { attribution: extmetadata.Attribution?.value, artist: extmetadata.Artist?.value, user, url: extmetadata.LicenseUrl?.value }
  }
  keep('flag-makers.json', makers)
}
// [who, license, the license's page, the picture's name on Commons]
function creditOf(file) {
  const { license } = pictures[file]
  if (FREE.test(license)) return null
  const { attribution, artist, user, url } = makers[file]
  return [MAKERS[file] ?? makerOf(attribution, user) ?? makerOf(artist, user) ?? UNNAMED, license, url?.replace(/^http:/, 'https:') ?? null, file]
}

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

// Not shown, for the swastika on them (Jay, 2026-12-29): some countries ban it, and Google Play may block an app there even when it's
// for history. The drawer has no flag in those years, as for anyone whose flag isn't known, and no other one takes their place.
const LEFT_OUT = new Set(['Flag of Germany (1935\u20131945).svg', 'Flag of the NSDAP (1920\u20131945).svg', 'War ensign of Germany (1938\u20131945).svg'])

// The years in a picture's own name, such as "Flag of Suriname (1959-1975).svg".
function yearsIn(file) {
  const [from, to] = [...file.matchAll(/(?<!\d)(1[0-9]\d\d|20[0-2]\d)(?!\d)/g)].map(([year]) => Number(year))
  if (from === undefined) return null
  if (to !== undefined && to >= from) return { from, to }
  return /(until|to|before|[-\u2013]) ?\d{4}\)/i.test(file) ? { from: null, to: from } : { from, to: null }
}
// Wikidata has Venezuela's (Q717) up to a century late. These are the years in the pictures' own names.
const DATES = {
  Q717: {
    'Flag of Venezuela (1811).svg': [1811, 1817],
    'Bandera de la Guerra a Muerte.svg': [1813, 1814],
    'Bandera de Angostura (20 de noviembre de 1817).svg': [1817, 1819],
    'Flag of Venezuela (1830-1836).svg': [1830, 1836],
    'Flag of Venezuela (1836–1859).svg': [1836, 1859],
    'Flag of Venezuela (1817 and 1859).svg': [1859, 1859],
    'Flag of Venezuela (1859–1863).svg': [1859, 1863],
    'Flag of Venezuela (1863–1905).svg': [1863, 1905],
    'Flag of Venezuela (1905–1930).svg': [1905, 1930]
  }
}
for (const [id, dates] of Object.entries(DATES)) for (const one of claims[id]?.flags ?? []) if (dates[one.file]) [one.from, one.to] = dates[one.file]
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
const credits = []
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
    if (LEFT_OUT.has(file) || !free.includes(file) || !existsSync(`${pathOf(file)}.webp`)) return []
    if (!indexOf.has(file)) {
      indexOf.set(file, images.push(readFileSync(`${pathOf(file)}.webp`).toString('base64')) - 1)
      credits.push(creditOf(file))
    }
    return [[indexOf.get(file), from, to]]
  })
  if (kept.length) flags[id] = kept
}
writeFileSync(join(ROOT, 'data/flags.json'), JSON.stringify({ flags, images, credits }))
const count = (name) => Object.keys(factsOf(name)).filter((id) => flags[id]).length
console.log(`${wanted.length} flags, ${free.length} free to use, ${images.length} written, ${credits.filter(Boolean).length} with a credit, ${(images.join('').length / 1e6).toFixed(1)} MB, for ${count('facts.json')} countries and ${count('state-facts.json')} states`)
