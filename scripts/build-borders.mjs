// Builds data/borders.json, which pack.mjs makes the app's files from: every country-level territory OpenHistoricalMap has from FROM_YEAR on, with its dates, as
// one TopoJSON (borders shared between versions are stored once). It reads OpenHistoricalMap's own boundary tiles for the
// whole world at ZOOM, kept in .tiles so a rebuild doesn't ask for them again: far too heavy for an app to read live (54 MB).
// A real app would build from OpenHistoricalMap's planet file instead: finer, and with each object's license tag, which the
// tiles leave out. Land it leaves blank is filled from others (fill.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'

import { cellsOf, fillBlanks, readBasemaps, readCliopatria } from './fill.mjs'
import { oneEach } from './overlaps.mjs'
import { degrees, fetchTiles, joinedOnce, placed, readTiles } from './tiles.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FROM_YEAR = 1500
// Countries and the like. Level 1 is empires and blocs, which lie over them.
const ADMIN_LEVEL = 2
const COLORS = 12
// Mapped as countries, but a church's province and a claim.
const NOT_PLACES = new Set(['Antilles Episcopal Conference', 'Germany within the borders of 31 December 1937'])
// A color of its own (its place in aging.ts's COLORS): the gold is far from Russia's red, the Soviet Union's blue and Canada's
// purple. In the red it had, Alaska looked like more of Russia (Jay, 2026-12-26).
const GIVEN = { 'United States': 2 }
// Weight (square degrees of the triangle a point makes) under which a point is dropped.
const SIMPLIFY = 0.0008

// Neighbors that are on the map at the same time get different colors, and a territory keeps its color as its borders change. It keeps
// the one it had in the last build too (`before`), as one name more or less would give nearly all of them others.
function colorAll(entries, before) {
  const at = new Map()
  for (const entry of entries) {
    for (const polygon of entry.grid)
      for (const ring of polygon)
        for (const [x, y] of ring) {
          const key = `${Math.round(x / 4)},${Math.round(y / 4)}`
          const here = at.get(key)
          if (here) here.add(entry)
          else at.set(key, new Set([entry]))
        }
  }
  const neighbors = new Map()
  const link = (a, b) => neighbors.set(a, (neighbors.get(a) ?? new Set()).add(b))
  for (const here of at.values()) {
    const list = [...here]
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]]
        if (a.n === b.n || a.s >= b.e || b.s >= a.e) continue
        link(a.n, b.n)
        link(b.n, a.n)
      }
  }
  const all = [...new Set(entries.map((entry) => entry.n))]
  const colors = new Map(all.flatMap((name) => (before.has(name) ? [[name, before.get(name)]] : [])))
  const used = Array(COLORS).fill(0)
  for (const color of colors.values()) used[color]++
  const names = all.filter((name) => !colors.has(name)).sort((a, b) => (neighbors.get(b)?.size ?? 0) - (neighbors.get(a)?.size ?? 0))
  for (const name of names) {
    const taken = Array(COLORS).fill(0)
    for (const other of neighbors.get(name) ?? []) if (colors.has(other)) taken[colors.get(other)]++
    const best = taken.map((clash, i) => [clash, used[i], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][2]
    colors.set(name, best)
    used[best]++
  }
  for (const [name, color] of Object.entries(GIVEN)) {
    colors.set(name, color)
    for (const other of neighbors.get(name) ?? []) {
      if (colors.get(other) !== color) continue
      const taken = Array(COLORS).fill(0)
      for (const one of neighbors.get(other)) taken[colors.get(one)]++
      colors.set(other, taken.map((clash, i) => [clash, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][1])
    }
  }
  return colors
}

await main()

async function main() {
  const began = Date.now()
  const step = (name) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${name}`)
  const file = join(ROOT, 'data/borders.json')
  const before = new Map(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).objects.borders.geometries.map(({ properties: { n, c } }) => [n, c]) : [])
  await fetchTiles()
  const { found, width } = readTiles([ADMIN_LEVEL], FROM_YEAR)
  step('tiles read')
  console.log(`${found.size} territories since ${FROM_YEAR}`)
  const joined = await joinedOnce(FROM_YEAR, found, width)
  step('pieces joined')
  console.log(`joined, ${joined.filter((one) => one.failed).length} left in pieces`)

  const { lon, lat } = degrees(width)
  const isPlace = ({ id }) => !['name', 'name_en'].some((key) => NOT_PLACES.has(found.get(id).p[key]))
  const mapped = placed(joined.filter(isPlace), found, width)
  step('names placed')
  const world = { width, lon, lat, fromYear: FROM_YEAR }
  mapped.push(...(await fillBlanks(mapped, await readCliopatria(FROM_YEAR), 1, world)))
  step('blank land filled from Cliopatria')
  if (!process.argv.includes('--no-gpl')) mapped.push(...(await fillBlanks(mapped, await readBasemaps(), 2, world)))
  step('and from historical-basemaps')
  const colors = colorAll(mapped, before)
  step('colored')
  const inDegrees = (grid) => grid.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [lon(x), lat(y)])))
  const entries = await oneEach(mapped, ({ grid }) => cellsOf(inDegrees(grid)), world)
  step('overlaps cut')
  // Largest first, so a small territory is drawn over one that holds it.
  entries.sort((a, b) => b.a - a.a)
  const features = entries.map(({ grid, a, ...properties }) => ({
    type: 'Feature',
    properties: { ...properties, a: Math.round(a), c: colors.get(properties.n) },
    geometry: { type: 'MultiPolygon', coordinates: inDegrees(grid) }
  }))
  const topo = simplify(presimplify(topology({ borders: { type: 'FeatureCollection', features } })), SIMPLIFY)
  step('simplified')
  const small = topology({ borders: (await import('topojson-client')).feature(topo, topo.objects.borders) }, 1e5)
  step('packed')
  const text = JSON.stringify(small)
  mkdirSync(join(ROOT, 'data'), { recursive: true })
  writeFileSync(file, text)
  console.log(`${features.length} written, ${(text.length / 1e6).toFixed(1)} MB, ${(gzipSync(text).length / 1e6).toFixed(1)} MB gzipped, ${small.arcs.length} arcs, ${small.arcs.reduce((n, arc) => n + arc.length, 0)} points`)
}
