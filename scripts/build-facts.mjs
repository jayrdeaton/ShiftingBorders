// Builds data/facts.json: what Wikidata (CC0) says about each state and people in data/borders.json, for the drawer. An outline
// is matched by the Wikidata item its own source gives it, and one from historical-basemaps, which gives none, by its name's
// English Wikipedia article (or the one articles.mjs gives it), kept only if that's about a state or a people. The short history
// is from the item's English Wikipedia article (CC BY-SA 4.0). Answers are kept in .facts; delete it to ask again.
// With 'states' it builds data/state-facts.json for data/states.json, matched by OpenHistoricalMap's own link alone: too many
// states share a name with another or with a city. One it doesn't link has the facts of the outline it carries on from, or that carries
// on from it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { ARTICLES } from './articles.mjs'
import { shortHistory } from './history.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const KEPT = join(ROOT, '.facts')
const OF_STATES = process.argv[2] === 'states'
const HEADERS = { 'user-agent': 'map-data-build/1.0' }
// How long to wait between two asks for articles.
const INTRODUCTION_WAIT_MS = 3000
mkdirSync(KEPT, { recursive: true })

const kept = async (name, get) => {
  const file = join(KEPT, `${name}.json`)
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(await get()))
  return JSON.parse(readFileSync(file, 'utf8'))
}
// The same for a list of things to look up, of which only those not kept yet are asked for. null is one that has no answer.
async function keptEach(name, keys, get) {
  const file = join(KEPT, `${name}.json`)
  const found = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const wanted = [...new Set(keys)].filter((key) => found[key] === undefined)
  if (wanted.length === 0) return found
  const got = await get(wanted)
  for (const key of wanted) found[key] = got[key] ?? null
  writeFileSync(file, JSON.stringify(found))
  return found
}
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

async function ask(url, init) {
  for (let tries = 0; ; tries++) {
    const response = await fetch(url, { ...init, headers: { ...HEADERS, ...init?.headers } })
    if (response.ok) return response.json()
    if (tries === 5) throw new Error(`${response.status} from ${new URL(url).host}`)
    await wait(Number(response.headers.get('retry-after') ?? 5) * 1000 * (tries + 1))
  }
}
const api = (host, params) => ask(`https://${host}/w/api.php`, { method: 'POST', body: new URLSearchParams({ format: 'json', formatversion: '2', ...params }) })

const { objects } = JSON.parse(readFileSync(join(ROOT, OF_STATES ? 'data/states.json' : 'data/borders.json'), 'utf8'))
const territories = objects.borders.geometries.map(({ properties }) => properties)

const ids = territories.flatMap(({ o }) => o ?? [])
const tags = await kept(OF_STATES ? 'ohm-tags-states' : 'ohm-tags', async () => {
  const found = {}
  for (const part of chunks(ids, 600)) {
    const { elements } = await ask('https://overpass-api.openhistoricalmap.org/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:120];rel(id:${part.join()});out tags;` }) })
    for (const one of elements) found[one.id] = one.tags.wikidata
  }
  return found
})

const isItem = (id) => /^Q\d+$/.test(id ?? '')
const given = territories.map(({ o, q }) => [q, tags[o]].find(isItem))
// A name another outline gives an item for has that one.
const byName = new Map()
territories.forEach(({ n }, i) => given[i] && !byName.has(n) && byName.set(n, given[i]))
const isCorrected = territories.map(({ n }, i) => !given[i] && Object.hasOwn(ARTICLES, n))
const titleOf = ({ n, s }) => {
  const title = Object.hasOwn(ARTICLES, n) ? ARTICLES[n] : n
  return typeof title === 'function' ? title(s) : title
}
const titles = OF_STATES ? [] : territories.flatMap((one, i) => (given[i] || (byName.has(one.n) && !isCorrected[i]) ? [] : (titleOf(one) ?? [])))
const articles = await keptEach('articles', titles, async (titles) => {
  const found = {}
  for (const part of chunks(titles, 50)) {
    const { query } = await api('en.wikipedia.org', { action: 'query', prop: 'pageprops', redirects: '1', titles: part.join('|') })
    const to = new Map([...(query.normalized ?? []), ...(query.redirects ?? [])].map((one) => [one.from, one.to]))
    const items = new Map(query.pages.flatMap((page) => (page.pageprops?.wikibase_item && page.pageprops.disambiguation === undefined ? [[page.title, page.pageprops.wikibase_item]] : [])))
    for (const title of part) {
      let at = title
      for (let i = 0; i < 4 && to.has(at); i++) at = to.get(at)
      if (items.has(at)) found[title] = items.get(at)
    }
  }
  return found
})

const items = OF_STATES ? given : territories.map((one, i) => given[i] ?? (isCorrected[i] ? articles[titleOf(one)] : (byName.get(one.n) ?? articles[one.n])))
const entities = await keptEach('entities', items.filter(Boolean), async (ids) => {
  const found = {}
  for (const part of chunks(ids, 50)) {
    const got = await api('www.wikidata.org', { action: 'wbgetentities', ids: part.join('|'), props: 'claims|labels|descriptions|sitelinks', languages: 'en', sitefilter: 'enwiki' })
    for (const [id, { claims, labels, descriptions, sitelinks }] of Object.entries(got.entities)) {
      const wanted = Object.fromEntries(['P31', 'P36', 'P122', 'P35', 'P37', 'P38', 'P140', 'P571', 'P576', 'P1082', 'P1365', 'P1366'].flatMap((p) => (claims?.[p] ? [[p, claims[p]]] : [])))
      found[id] = { claims: wanted, label: labels?.en?.value, about: descriptions?.en?.value, article: sitelinks?.enwiki?.title }
    }
  }
  return found
})

const valueOf = (claim) => claim.mainsnak?.datavalue?.value
const yearOf = (value) => {
  const found = /^([+-])(\d+)-/.exec(value?.time ?? '')
  return found && value.precision >= 9 ? Number(found[1] + found[2]) : undefined
}
const linked = new Set(
  Object.values(entities)
    .filter(Boolean)
    .flatMap(({ claims }) =>
      Object.values(claims)
        .flat()
        .flatMap((claim) => valueOf(claim)?.id ?? [])
    )
)
// All at once from the query service: the API limits how often it's asked.
const labels = await keptEach('labels', linked, async (ids) => {
  const found = {}
  for (const part of chunks(ids, 3000)) {
    const query = `SELECT ?item ?en ?mul WHERE { VALUES ?item { ${part.map((id) => `wd:${id}`).join(' ')} } OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en) = "en") } OPTIONAL { ?item rdfs:label ?mul FILTER(LANG(?mul) = "mul") } }`
    const { results } = await ask('https://query.wikidata.org/sparql', { method: 'POST', headers: { accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query }) })
    for (const { item, en, mul } of results.bindings) found[item.value.split('/').at(-1)] = en?.value ?? mul?.value
  }
  return found
})

const STATE = /state|country|empire|kingdom|republic|khanate|sultanate|emirate|caliphate|dynasty|duchy|principality|colony|protectorate|territory|confederation|chiefdom|tribe|people|ethnic|polity|monarchy|dominion|shogunate|viceroyalty|civilization|indigenous|nation|mandate|imamate|city-state|union|culture|voivod|hordes?|region|province|captaincy|dependency/i
// What an outline's own source can link to that isn't the state itself.
const OTHER = /battle|siege|invasion|war$|disambiguation|language|dialect|aspect of history|Wikimedia|family name|album|film|treaty|^human$/i
const best = (claims = []) => claims.filter((claim) => claim.rank !== 'deprecated' && valueOf(claim))
// A list of [name, from, to], the years left out where Wikidata has none.
const dated = (claims) =>
  best(claims).flatMap((claim) => {
    const name = labels[valueOf(claim).id]
    const [from, to] = ['P580', 'P582'].map((p) => yearOf(claim.qualifiers?.[p]?.[0]?.datavalue?.value))
    return name ? [[name, from ?? null, to ?? null]] : []
  })
const names = (claims) => [...new Set(best(claims).flatMap((claim) => labels[valueOf(claim).id] ?? []))]
// Those of the whole place, not of a part of it (P518), as Hawaiian is of Hawaii alone, and only the ones Wikidata prefers where it does.
// Where each is of a part, as in Belgium, they're all of them.
const ofWhole = (claims) => {
  const unlimited = best(claims).filter((claim) => !claim.qualifiers?.P518)
  const whole = unlimited.length ? unlimited : best(claims)
  const preferred = whole.filter((claim) => claim.rank === 'preferred')
  return names(preferred.length ? preferred : whole)
}
// The first few, and how many more there are.
const MOST_NAMED = 4
const shortened = (list) => (list.length > MOST_NAMED ? [...list.slice(0, MOST_NAMED - 1), `and ${list.length - MOST_NAMED + 1} more`] : list)
// Where Wikidata has them wrong. It marks the United States' English as out of date, for being made official only in 2025, prefers one
// of two languages for Kyrgyzstan and the Islamic Republic of Afghanistan, and Azerbaijan's sign language to Azerbaijani, and has a
// people, the Kalmyks, among the Don Cossacks' religions.
const LANGUAGES = { Q30: ['English'], Q813: ['Kyrgyz', 'Russian'], Q30747910: ['Pashto', 'Persian'], Q227: ['Azerbaijani'] }
const FAITHS = { Q1057292: ['Eastern Orthodoxy', 'Old Believers', 'Tibetan Buddhism'] }
// None at all where there are many, as any few of them would mislead.
const few = (claims) => (names(claims).length > 3 ? [] : names(claims))

const facts = {}
let refused = 0
for (const [i, id] of items.entries()) {
  if (!id || facts[id] || !entities[id]) continue
  const { claims, about, article } = entities[id]
  const kinds = names(claims.P31)
  const isState = kinds.some((kind) => STATE.test(kind))
  if (given[i] || isCorrected[i] || byName.has(territories[i].n) ? !isState && kinds.some((kind) => OTHER.test(kind)) : !isState || OTHER.test(about ?? '')) {
    refused++
    continue
  }
  const began = best(claims.P571)
    .map((claim) => yearOf(valueOf(claim)))
    .filter((year) => year !== undefined)
  const ended = best(claims.P576)
    .map((claim) => yearOf(valueOf(claim)))
    .filter((year) => year !== undefined)
  const people = best(claims.P1082).flatMap((claim) => {
    const year = yearOf(claim.qualifiers?.P585?.[0]?.datavalue?.value)
    return year >= 1450 ? [[year, Math.round(Number(valueOf(claim).amount))]] : []
  })
  const rulers = dated(claims.P35).filter(([, from]) => from !== null)
  const fact = {
    about,
    article,
    began: began.length ? Math.min(...began) : undefined,
    ended: ended.length ? Math.max(...ended) : undefined,
    capital: dated(claims.P36),
    ruler: rulers,
    government: dated(claims.P122),
    language: shortened(LANGUAGES[id] ?? ofWhole(claims.P37)),
    money: dated(claims.P38),
    faith: shortened(FAITHS[id] ?? ofWhole(claims.P140)),
    // One count for every few years, whole.
    people: people.sort((a, b) => a[0] - b[0]).filter(([year], k, all) => k === all.length - 1 || Math.floor(all[k + 1][0] / 5) > Math.floor(year / 5)),
    before: few(claims.P1365),
    after: few(claims.P1366)
  }
  facts[id] = Object.fromEntries(Object.entries(fact).filter(([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0)))
}

// The start of each article. Twenty at a time is the most it gives, and it makes a build wait between them, so each answer is
// kept as it comes and a build that's stopped carries on from there.
const INTRODUCTIONS = join(KEPT, 'introductions.json')
const introductions = existsSync(INTRODUCTIONS) ? JSON.parse(readFileSync(INTRODUCTIONS, 'utf8')) : {}
const missing = [...new Set(Object.values(facts).flatMap(({ article }) => (article && introductions[article] === undefined ? article : [])))]
for (const [i, part] of chunks(missing, 20).entries()) {
  if (i > 0) await wait(INTRODUCTION_WAIT_MS)
  const { query } = await api('en.wikipedia.org', { action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20', redirects: '1', titles: part.join('|') })
  const texts = new Map(query.pages.map(({ title, extract }) => [title, extract]))
  const to = new Map([...(query.normalized ?? []), ...(query.redirects ?? [])].map((one) => [one.from, one.to]))
  for (const title of part) {
    let at = title
    for (let k = 0; k < 4 && to.has(at); k++) at = to.get(at)
    introductions[title] = texts.get(at) ?? ''
  }
  writeFileSync(INTRODUCTIONS, JSON.stringify(introductions))
  console.log(`${Math.min((i + 1) * 20, missing.length)} of ${missing.length} articles`)
}
for (const fact of Object.values(facts)) if (fact.article) fact.history = shortHistory(introductions[fact.article] ?? '')

// OpenHistoricalMap leaves some of a state's outlines without the link its others have, as it does Texas since 2000. Those of the name
// in the place right before and after are the state too, as long as the facts are of its time. A gap between them isn't enough: an Inca
// province isn't the department of Peru that has its name now.
const DAYS = 0.01
const NEAR_KM = 500
const kmBetween = (a, b) => Math.hypot((((a[0] - b[0] + 540) % 360) - 180) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180), a[1] - b[1]) * 111.2
const carriesOn = (one, other) => one.n === other.n && Math.min(Math.abs(one.s - other.e), Math.abs(other.s - one.e)) <= DAYS && kmBetween(one.at, other.at) <= NEAR_KM
const isOfTime = ({ s, e }, { began = -Infinity, ended = Infinity }) => e >= began && s < ended + 1
const lent = []
for (let isMore = OF_STATES; isMore;) {
  isMore = false
  for (const [i, one] of territories.entries()) {
    if (facts[items[i]]) continue
    const from = territories.findIndex((other, j) => facts[items[j]] && carriesOn(one, other) && isOfTime(one, facts[items[j]]))
    if (from < 0) continue
    items[i] = items[from]
    lent.push(`${one.n} ${one.from} to ${one.to ?? 'today'}: ${facts[items[i]].article ?? items[i]}`)
    isMore = true
  }
}
if (lent.length) console.log(`${lent.length} outlines have the facts of the one before or after:\n  ${lent.join('\n  ')}`)

writeFileSync(join(ROOT, OF_STATES ? 'data/state-facts.json' : 'data/facts.json'), JSON.stringify({ items: items.map((id) => (facts[id] ? id : 0)), facts }))
const has = (key) => Object.values(facts).filter((one) => one[key]).length
console.log(`${items.filter((id) => facts[id]).length} of ${territories.length} outlines matched, ${Object.keys(facts).length} items (${refused} refused), ${given.filter(Boolean).length} by their source's own link`)
console.log(['about', 'history', 'capital', 'ruler', 'government', 'language', 'faith', 'people', 'began', 'before', 'after', 'article'].map((key) => `${key} ${has(key)}`).join(', '))
