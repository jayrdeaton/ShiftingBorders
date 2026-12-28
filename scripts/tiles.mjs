// OpenHistoricalMap's own boundary tiles for the whole world at ZOOM, kept in .tiles, and the outlines in them: what
// build-borders.mjs makes the countries from and build-states.mjs the states.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { gunzipSync } from 'node:zlib'

import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import * as polyclip from 'polyclip-ts'
import polygonClipping from 'polygon-clipping'
import polylabel from 'polylabel'

const TILES = join(dirname(fileURLToPath(import.meta.url)), '..', '.tiles')
const ZOOM = 3
const SIDE = 2 ** ZOOM

export const area2 = (ring) => ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)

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

if (!isMainThread) parentPort.postMessage(workerData.map(join1))

export async function fetchTiles() {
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

// The outlines of these levels that were there in or after a year, each in its pieces, one from every tile it's in.
export function readTiles(levels, fromYear) {
  const found = new Map()
  let width = 0
  for (let x = 0; x < SIDE; x++) {
    for (let y = 0; y < SIDE; y++) {
      const raw = readFileSync(join(TILES, `${ZOOM}-${x}-${y}.pbf`))
      const { boundaries } = new VectorTile(new PbfReader(raw[0] === 0x1f ? gunzipSync(raw) : raw)).layers
      if (!boundaries) continue
      width = boundaries.extent * SIDE
      for (let i = 0; i < boundaries.length; i++) {
        const feature = boundaries.feature(i)
        const p = feature.properties
        if (feature.type !== 3 || !levels.includes(p.admin_level) || p.start_decdate === undefined || (p.end_decdate ?? 9999) < fromYear) continue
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

// Every outline in one piece. Joining is the slow part, so it's kept for the next build. Delete .tiles to start over.
export async function joinedOnce(name, found, width) {
  const kept = join(TILES, `joined-${ZOOM}-${name}.json`)
  if (!existsSync(kept)) writeFileSync(kept, JSON.stringify(await joinAll(found, width)))
  return JSON.parse(readFileSync(kept, 'utf8'))
}

// From the tiles' units to degrees.
export const degrees = (width) => ({ lon: (x) => (x / width) * 360 - 180, lat: (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / width))) * 180) / Math.PI })

const isInside = (polygons, [x, y]) => {
  let inside = false
  for (const polygon of polygons) for (const ring of polygon) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > y !== ring[j][1] > y && x < ring[j][0] + ((y - ring[j][1]) / (ring[i][1] - ring[j][1])) * (ring[i][0] - ring[j][0])) inside = !inside
  return inside
}
const isYear = (date) => /^-?\d+$/.test(date ?? '')
// How alike in size two outlines of one name at one time have to be, to be the same one mapped twice.
const SAME_SIZE = 0.75

// A date is often only a year, and an outline that ends in 1537 is taken to last to the end of it and the next to start with it,
// so both were drawn that whole year, one over the other. Here the first ends as the next starts. An outline that's mapped twice
// over some years is there once.
function handOver(entries) {
  const starting = new Map()
  for (const one of entries) if (one.from) starting.set(Math.floor(one.s), [...(starting.get(Math.floor(one.s)) ?? []), one])
  for (const one of entries) {
    if (!one.to) continue
    const year = Math.floor(one.e)
    const next = (starting.get(year) ?? []).filter((other) => other !== one && other.s > one.s && other.s < one.e && (isInside(other.grid, one.spot) || (other.n === one.n && isInside(one.grid, other.spot))))
    if (next.length === 0) continue
    if (isYear(one.to)) one.e = Math.min(...next.map(({ s }) => s))
    else for (const other of next) if (isYear(other.from) && other.e > one.e) other.s = one.e
  }
  const byName = new Map()
  for (const one of entries) byName.set(one.n, [...(byName.get(one.n) ?? []), one])
  const again = new Set()
  for (const list of byName.values()) {
    list.sort((a, b) => a.s - b.s || b.e - a.e)
    list.forEach((one, i) => {
      for (const next of list.slice(i + 1)) {
        if (again.has(one) || again.has(next) || next.s >= one.e || Math.min(one.a, next.a) < SAME_SIZE * Math.max(one.a, next.a)) continue
        if (!isInside(one.grid, next.spot) || !isInside(next.grid, one.spot)) continue
        if (next.e <= one.e) again.add(next)
        else one.e = next.s
      }
    })
  }
  return entries.filter((one) => !again.has(one) && one.e > one.s)
}

// 'Ethiopia (1991-1993)' and 'Ethiopia (1993-)' are one name, so they keep one color.
const undated = (name) => name.replace(/ \(\d{4}([-\u2013](\d{4})?)?\)$/, '')

// Nothing is anyone's south of this. OpenHistoricalMap has two of the seven claims to Antarctica, Australia's until 1983 and France's
// as Madagascar's, which put Australia's name on the ice and nearly doubled its size (2026-12-27).
const ANTARCTIC = -60

// Each outline with its name, dates and where its name goes.
export function placed(joined, found, width) {
  const { lon, lat } = degrees(width)
  const entries = joined.flatMap(({ id, polygons: all }) => {
    const polygons = all.filter(([ring]) => ring.some(([, y]) => lat(y) > ANTARCTIC))
    if (polygons.length === 0) return []
    const { p } = found.get(id)
    const largest = polygons.reduce((a, b) => (Math.abs(area2(b[0])) > Math.abs(area2(a[0])) ? b : a))
    const at = polylabel(largest, 2)
    return [{ grid: polygons, spot: at, o: -id, n: undated(p.name_en ?? p.name ?? 'Unnamed'), s: p.start_decdate, e: p.end_decdate ?? 9999, from: String(p.start_date), to: p.end_date === undefined ? undefined : String(p.end_date), a: Math.abs(area2(largest[0])) / 2, at: [lon(at[0]), lat(at[1])].map((v) => +v.toFixed(2)) }]
  })
  return handOver(entries).map(({ spot, ...entry }) => entry)
}
