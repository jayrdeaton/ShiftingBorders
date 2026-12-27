// Builds data/reasons.json: why an outline of data/borders.json or data/states.json began and ended, in a few words, as
// OpenHistoricalMap has it (CC0), by the outline's number there: [start, end], with null where it says nothing or nothing that can be
// shown (reasons.mjs). Its answers are kept in .facts; delete reasons.json there to ask again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { cleanReason, CORRECTIONS } from './reasons.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const KEPT = join(ROOT, '.facts', 'reasons.json')
const AT_ONCE = 600
mkdirSync(dirname(KEPT), { recursive: true })

const ids = ['borders', 'states'].flatMap((name) => JSON.parse(readFileSync(join(ROOT, 'data', `${name}.json`), 'utf8')).objects.borders.geometries.flatMap(({ properties }) => properties.o ?? []))
const kept = existsSync(KEPT) ? JSON.parse(readFileSync(KEPT, 'utf8')) : {}
const wanted = [...new Set(ids)].filter((id) => kept[id] === undefined)
for (let i = 0; i < wanted.length; i += AT_ONCE) {
  const part = wanted.slice(i, i + AT_ONCE)
  const response = await fetch('https://overpass-api.openhistoricalmap.org/api/interpreter', { method: 'POST', headers: { 'user-agent': 'map-data-build/1.0' }, body: new URLSearchParams({ data: `[out:json][timeout:120];rel(id:${part.join()});out tags;` }) })
  if (!response.ok) throw new Error(`${response.status} from OpenHistoricalMap`)
  const found = new Map((await response.json()).elements.map(({ id, tags }) => [id, tags]))
  for (const id of part) {
    const tags = found.get(id) ?? {}
    kept[id] = ['start', 'end'].map((side) => tags[`${side}_event`] ?? tags[`${side}_date:cause`] ?? tags[`${side}_date:event`] ?? null)
  }
  writeFileSync(KEPT, JSON.stringify(kept))
}

const reasons = {}
let left = 0
for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
  const both = kept[id].map((text, side) => {
    const corrected = CORRECTIONS[id]?.[side ? 'end' : 'start']
    const clean = corrected === undefined ? cleanReason(text) : corrected
    if (text && !clean) left++
    return clean ?? null
  })
  if (both.some(Boolean)) reasons[id] = both
}
writeFileSync(join(ROOT, 'data/reasons.json'), JSON.stringify(reasons))
console.log(`${Object.keys(reasons).length} of ${new Set(ids).size} outlines have a reason, ${left} reasons left out`)
