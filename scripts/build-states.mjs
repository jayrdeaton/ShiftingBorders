// Builds data/states.json, the states, provinces and the like inside the countries of data/borders.json, in the same form: every
// one OpenHistoricalMap has from FROM_YEAR on, with its dates. It has some countries' in every year and others' not at all.
// It's from the same tiles as the countries (tiles.mjs). Run after build-borders.mjs.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { feature } from 'topojson-client'
import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'

import { area2, degrees, fetchTiles, joinedOnce, placed, readTiles } from './tiles.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FROM_YEAR = 1500
// 4 is states and provinces, 3 what some countries have over them (the Soviet republics, the crowns of Spain).
const LEVELS = [3, 4]
const SIMPLIFY = 0.0008
// What isn't a state: the church's provinces, claims, and groups of states drawn round them.
const KINDS = new Set(['ecclesiastical_province', 'federal_district', 'imperial_circle', 'non-county_area', 'statistical'])
const NOT_A_STATE = /disput|\bclaim|misclaimed|proposed state|uncertain boundary|cession|plebiscite|ecclesiastical|^diocese|^British (Overseas|Dependent) Territories$/i
// Outlines OpenHistoricalMap tags with terms that don't go with this app's GPL-3.0, looked up 2026-12-26 (docs/development.md):
// Córdoba (CC BY-SA 3.0), and Corsica since 1970 and with Provence in the 1960s (ODbL).
const OTHER_TERMS = new Set([2803889, 2963973, 2964048])
// A whole country again too, but one that's had others cut out of it (overlaps.mjs): the Netherlands with Luxembourg, and the Oregon Country.
const COUNTRIES = new Set([2841617, 2877907])
// How nearly a country's own outline one has to be to be that country again: the share of the larger's size, and degrees.
const SAME_SIZE = 0.9
const SAME_EDGE = 0.5

const boundsOf = (polygons) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [ring] of polygons)
    for (const [x, y] of ring) {
      box[0] = Math.min(box[0], x)
      box[1] = Math.min(box[1], y)
      box[2] = Math.max(box[2], x)
      box[3] = Math.max(box[3], y)
    }
  return box
}
const sizeOf = (polygons) => polygons.reduce((sum, [ring]) => sum + Math.abs(area2(ring)), 0)

await fetchTiles()
const { found, width } = readTiles(LEVELS, FROM_YEAR)
const all = found.size
for (const [id, { p }] of found) if (KINDS.has(p.border_type) || p.type !== 'administrative' || !(p.name_en ?? p.name) || NOT_A_STATE.test(p.name_en ?? p.name) || OTHER_TERMS.has(-id) || COUNTRIES.has(-id)) found.delete(id)
const joined = await joinedOnce(`states-${FROM_YEAR}`, found, width)
const { lon, lat } = degrees(width)
const entries = placed(
  joined.filter(({ id }) => found.has(id)),
  found,
  width
).map((entry) => {
  const polygons = entry.grid.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [lon(x), lat(y)])))
  return { ...entry, polygons, box: boundsOf(polygons), size: sizeOf(polygons) }
})

// Some are a whole country again, at its own dates or near them.
const topo = JSON.parse(readFileSync(join(ROOT, 'data/borders.json'), 'utf8'))
const countries = feature(topo, topo.objects.borders).features.flatMap(({ geometry, properties: { s, e } }) => {
  if (!geometry) return []
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  return [{ s, e, box: boundsOf(polygons), size: sizeOf(polygons) }]
})
const isCountry = ({ s, e, box, size }) => {
  const [from, to] = [Math.max(s, FROM_YEAR), Math.min(e, 2100)]
  let years = 0
  for (const one of countries) {
    if (Math.min(size, one.size) < SAME_SIZE * Math.max(size, one.size) || box.some((edge, i) => Math.abs(edge - one.box[i]) > SAME_EDGE)) continue
    years += Math.max(0, Math.min(to, one.e) - Math.max(from, one.s))
  }
  return years > (to - from) / 2
}
const states = entries.filter((entry) => !isCountry(entry))
// Largest first, as the countries are, so the last to hold a spot is the smallest.
states.sort((a, b) => b.a - a.a)
const features = states.map(({ polygons, o, n, s, e, from, to, a, at }) => ({ type: 'Feature', properties: { o, n, s, e, from, to, at, a: Math.round(a) }, geometry: { type: 'MultiPolygon', coordinates: polygons } }))
const simple = simplify(presimplify(topology({ borders: { type: 'FeatureCollection', features } })), SIMPLIFY)
const small = topology({ borders: feature(simple, simple.objects.borders) }, 1e5)
const text = JSON.stringify(small)
writeFileSync(join(ROOT, 'data/states.json'), text)
console.log(`${all} outlines, ${all - found.size} not states, ${entries.length - states.length} the same as a country, ${features.length} written, ${(text.length / 1e6).toFixed(1)} MB, ${small.arcs.length} arcs`)
