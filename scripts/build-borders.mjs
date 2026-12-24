// Builds data/borders.json, which pack.mjs makes the app's files from: every country-level territory OpenHistoricalMap has from FROM_YEAR on, with its dates, as
// one TopoJSON (borders shared between versions are stored once). It reads OpenHistoricalMap's own boundary tiles for the
// whole world at ZOOM, kept in .tiles so a rebuild doesn't ask for them again: far too heavy for an app to read live (54 MB).
// A real app would build from OpenHistoricalMap's planet file instead: finer, and with each object's license tag, which the
// tiles leave out. Land it leaves blank is filled from others (fill.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { gunzipSync, gzipSync } from 'node:zlib'

import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import * as polyclip from 'polyclip-ts'
import polygonClipping from 'polygon-clipping'
import polylabel from 'polylabel'
import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'

import { fillBlanks, readBasemaps, readCliopatria } from './fill.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TILES = join(ROOT, '.tiles')
const ZOOM = 3
const SIDE = 2 ** ZOOM
const FROM_YEAR = 1500
// Countries and the like. Level 1 is empires and blocs, which lie over them.
const ADMIN_LEVEL = 2
const COLORS = 12
// Weight (square degrees of the triangle a point makes) under which a point is dropped.
const SIMPLIFY = 0.0008

const area2 = (ring) => ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)

// A tile's rings as polygons: in a vector tile a ring that winds the outer way starts one, and the rest are its holes.
function toPolygons(rings) {
  const polygons = []
  for (const ring of rings) {
    if (ring.length < 4) continue
    const area = area2(ring)
    if (area === 0) continue
    if (area > 0) polygons.push([ring])
    else polygons.at(-1)?.push(ring)
  }
  return polygons
}

const xs = (polygons) => polygons.flatMap((polygon) => polygon[0].map(([x]) => x))

// The tiles overlap a little, so a territory's pieces are joined into one, and what hangs past the edge of the world is cut.
function join1({ id, pieces, width }) {
  const world = [
    [
      [
        [0, -width],
        [width, -width],
        [width, 2 * width],
        [0, 2 * width],
        [0, -width]
      ]
    ]
  ]
  const over = xs(pieces.flat()).some((x) => x < 0 || x > width)
  if (pieces.length === 1 && !over) return { id, polygons: pieces[0] }
  for (const lib of [polygonClipping, polyclip]) {
    try {
      const joined = lib.union(pieces[0], ...pieces.slice(1))
      return { id, polygons: over ? lib.intersection(joined, world[0]) : joined }
    } catch {}
  }
  return { id, polygons: pieces.flat(), failed: true }
}

if (!isMainThread) {
  parentPort.postMessage(workerData.map(join1))
} else {
  await main()
}

async function fetchTiles() {
  mkdirSync(TILES, { recursive: true })
  const wanted = Array.from({ length: SIDE * SIDE }, (_, i) => [i % SIDE, Math.floor(i / SIDE)]).filter(([x, y]) => !existsSync(join(TILES, `${ZOOM}-${x}-${y}.pbf`)))
  const next = async () => {
    for (let tile = wanted.shift(); tile; tile = wanted.shift()) {
      const [x, y] = tile
      const response = await fetch(`https://vtiles.openhistoricalmap.org/maps/ohm_admin/${ZOOM}/${x}/${y}.pbf`)
      if (!response.ok) throw new Error(`Tile ${x},${y}: ${response.status}`)
      writeFileSync(join(TILES, `${ZOOM}-${x}-${y}.pbf`), Buffer.from(await response.arrayBuffer()))
    }
  }
  await Promise.all([next(), next(), next()])
}

function readTiles() {
  const found = new Map()
  let width = 0
  for (let x = 0; x < SIDE; x++) {
    for (let y = 0; y < SIDE; y++) {
      const raw = readFileSync(join(TILES, `${ZOOM}-${x}-${y}.pbf`))
      const { boundaries } = new VectorTile(new Pbf(raw[0] === 0x1f ? gunzipSync(raw) : raw)).layers
      if (!boundaries) continue
      width = boundaries.extent * SIDE
      for (let i = 0; i < boundaries.length; i++) {
        const feature = boundaries.feature(i)
        const p = feature.properties
        if (feature.type !== 3 || p.admin_level !== ADMIN_LEVEL || p.start_decdate === undefined || (p.end_decdate ?? 9999) < FROM_YEAR) continue
        const rings = feature.loadGeometry().map((ring) => ring.map((at) => [at.x + x * boundaries.extent, at.y + y * boundaries.extent]))
        const polygons = toPolygons(rings)
        if (polygons.length === 0) continue
        const entry = found.get(p.osm_id) ?? { id: p.osm_id, p, pieces: [] }
        entry.pieces.push(polygons)
        found.set(p.osm_id, entry)
      }
    }
  }
  return { found, width }
}

async function joinAll(found, width) {
  const jobs = [...found.values()].map(({ id, pieces }) => ({ id, pieces, width }))
  jobs.sort((a, b) => JSON.stringify(b.pieces).length - JSON.stringify(a.pieces).length)
  const count = Math.max(1, Math.min(3, availableParallelism() - 2))
  const shares = Array.from({ length: count }, (_, i) => jobs.filter((_, j) => j % count === i))
  const results = await Promise.all(
    shares.map(
      (share) =>
        new Promise((resolve, reject) => {
          new Worker(fileURLToPath(import.meta.url), { workerData: share }).once('message', resolve).once('error', reject)
        })
    )
  )
  return results.flat()
}

// Neighbors that are on the map at the same time get different colors, and a territory keeps its color as its borders change.
function colorAll(entries) {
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
  const colors = new Map()
  const used = Array(COLORS).fill(0)
  const names = [...new Set(entries.map((entry) => entry.n))].sort((a, b) => (neighbors.get(b)?.size ?? 0) - (neighbors.get(a)?.size ?? 0))
  for (const name of names) {
    const taken = Array(COLORS).fill(0)
    for (const other of neighbors.get(name) ?? []) if (colors.has(other)) taken[colors.get(other)]++
    const best = taken.map((clash, i) => [clash, used[i], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][2]
    colors.set(name, best)
    used[best]++
  }
  return colors
}

async function main() {
  const began = Date.now()
  const step = (name) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${name}`)
  await fetchTiles()
  const { found, width } = readTiles()
  step('tiles read')
  console.log(`${found.size} territories since ${FROM_YEAR}`)
  // Joining is the slow part, so it's kept for the next build. Delete .tiles to start over.
  const kept = join(TILES, `joined-${ZOOM}-${FROM_YEAR}.json`)
  if (!existsSync(kept)) writeFileSync(kept, JSON.stringify(await joinAll(found, width)))
  const joined = JSON.parse(readFileSync(kept, 'utf8'))
  step('pieces joined')
  console.log(`joined, ${joined.filter((one) => one.failed).length} left in pieces`)

  const lon = (x) => (x / width) * 360 - 180
  const lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / width))) * 180) / Math.PI
  const entries = joined.flatMap(({ id, polygons }) => {
    if (polygons.length === 0) return []
    const { p } = found.get(id)
    const largest = polygons.reduce((a, b) => (Math.abs(area2(b[0])) > Math.abs(area2(a[0])) ? b : a))
    const at = polylabel(largest, 2)
    return [{ grid: polygons, o: -id, n: p.name_en ?? p.name ?? 'Unnamed', s: p.start_decdate, e: p.end_decdate ?? 9999, from: String(p.start_date), to: p.end_date === undefined ? undefined : String(p.end_date), a: Math.abs(area2(largest[0])) / 2, at: [lon(at[0]), lat(at[1])].map((v) => +v.toFixed(2)) }]
  })
  step('names placed')
  const world = { width, lon, lat, fromYear: FROM_YEAR }
  entries.push(...(await fillBlanks(entries, await readCliopatria(FROM_YEAR), 1, world)))
  step('blank land filled from Cliopatria')
  if (!process.argv.includes('--no-gpl')) entries.push(...(await fillBlanks(entries, await readBasemaps(), 2, world)))
  step('and from historical-basemaps')
  const colors = colorAll(entries)
  step('colored')
  // Largest first, so a small territory is drawn over one that holds it.
  entries.sort((a, b) => b.a - a.a)
  const features = entries.map(({ grid, a, ...properties }) => ({
    type: 'Feature',
    properties: { ...properties, a: Math.round(a), c: colors.get(properties.n) },
    geometry: { type: 'MultiPolygon', coordinates: grid.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [lon(x), lat(y)]))) }
  }))
  const topo = simplify(presimplify(topology({ borders: { type: 'FeatureCollection', features } })), SIMPLIFY)
  step('simplified')
  const small = topology({ borders: (await import('topojson-client')).feature(topo, topo.objects.borders) }, 1e5)
  step('packed')
  const text = JSON.stringify(small)
  mkdirSync(join(ROOT, 'data'), { recursive: true })
  writeFileSync(join(ROOT, 'data/borders.json'), text)
  console.log(`${features.length} written, ${(text.length / 1e6).toFixed(1)} MB, ${(gzipSync(text).length / 1e6).toFixed(1)} MB gzipped, ${small.arcs.length} arcs, ${small.arcs.reduce((n, arc) => n + arc.length, 0)} points`)
}
