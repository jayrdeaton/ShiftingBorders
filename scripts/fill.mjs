// Fills the land OpenHistoricalMap leaves blank, year by year, from sources that are rougher than it is, each only where the
// ones before it have nothing. Their outlines are marked `x`, the number of the source, and their dates are approximate.
// 1. Cliopatria's states (Seshat Global History Databank, CC BY 4.0,
//    https://github.com/Seshat-Global-History-Databank/cliopatria), traced from map images.
// 2. historical-basemaps' states and peoples (https://github.com/aourednik/historical-basemaps), one map for each of some
//    years, shown until the next. It's GPL-3.0, as this app is for it
//    (README, License). `--no-gpl` leaves it out.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

import * as polyclip from 'polyclip-ts'
import polygonClipping from 'polygon-clipping'
import polylabel from 'polylabel'
import { feature } from 'topojson-client'
import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'

const VERSION = 'v0.2.2'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIR = join(ROOT, '.cliopatria')
// The commit, so a rebuild gets the same maps.
const BASEMAPS = '2bc211ee968eef5706857a171e68c199ae47c80f'
const MAPS = join(ROOT, '.basemaps')
const MAP_YEARS = [1500, 1530, 1600, 1650, 1700, 1715, 1783, 1800, 1815, 1871, 1880, 1900, 1914, 1920]
// By then OpenHistoricalMap has nearly everything.
const MAPS_END = 1930
// Not a state or a people.
const NOT_NAMES = new Set(['Africa', 'Antarctica'])
// What's blank is worked out on a grid of this many degrees, then cut out exactly.
const CELL = 0.5
const COLS = 360 / CELL
const ROWS = 180 / CELL
// A state at least this blank goes in whole. One less so (its frontier is only drawn differently, or part of it is already on
// the map under another name) keeps just its big blank pieces.
const MOSTLY_BLANK = 0.6
const BIG_KM2 = 20000
const SPECK_KM2 = 300
// Square degrees, as SIMPLIFY in build-borders.mjs: coarser, as these outlines are rougher to begin with.
const SIMPLIFY = 0.004

const KM = 111.32
const cellKm2 = (row) => (CELL * KM) ** 2 * Math.cos(((-90 + (row + 0.5) * CELL) * Math.PI) / 180)
const polygonsOf = ({ type, coordinates }) => (type === 'Polygon' ? [coordinates] : coordinates)

// The grid's cells whose middles lie in some polygons (degrees), a row at a time.
export function cellsOf(polygons) {
  const crossings = new Map()
  for (const polygon of polygons)
    for (const ring of polygon)
      for (let i = 0; i < ring.length; i++) {
        const [x1, y1] = ring[i]
        const [x2, y2] = ring[(i + 1) % ring.length]
        if (y1 === y2) continue
        const [low, high] = y1 < y2 ? [y1, y2] : [y2, y1]
        for (let row = Math.max(0, Math.ceil((low + 90) / CELL - 0.5)); row < ROWS && -90 + (row + 0.5) * CELL < high; row++) {
          const y = -90 + (row + 0.5) * CELL
          const at = x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)
          const here = crossings.get(row)
          if (here) here.push(at)
          else crossings.set(row, [at])
        }
      }
  const cells = []
  for (const [row, at] of crossings) {
    at.sort((a, b) => a - b)
    for (let i = 0; i + 1 < at.length; i += 2) for (let col = Math.max(0, Math.ceil((at[i] + 180) / CELL - 0.5)); col < COLS && -180 + (col + 0.5) * CELL < at[i + 1]; col++) cells.push(row * COLS + col)
  }
  return cells
}

export async function readCliopatria(fromYear) {
  const file = join(DIR, 'cliopatria.geojson')
  if (!existsSync(file)) {
    mkdirSync(DIR, { recursive: true })
    const response = await fetch(`https://raw.githubusercontent.com/Seshat-Global-History-Databank/cliopatria/${VERSION}/cliopatria.geojson.zip`)
    if (!response.ok) throw new Error(`Source ${source}: ${response.status}`)
    const zip = join(DIR, 'cliopatria.geojson.zip')
    writeFileSync(zip, Buffer.from(await response.arrayBuffer()))
    execFileSync('unzip', ['-oq', zip, '-d', DIR])
  }
  // Names in brackets are groups of states and claims over others, not states.
  return JSON.parse(readFileSync(file, 'utf8'))
    .features.filter(({ properties: p, geometry }) => geometry && p.Type === 'POLITY' && !p.Name.startsWith('(') && p.ToYear >= fromYear)
    .map(({ properties: p, geometry }) => ({ name: p.Name, from: p.FromYear, to: p.ToYear, q: p.Wikidata || undefined, geometry }))
}

export async function readBasemaps() {
  mkdirSync(MAPS, { recursive: true })
  const maps = await Promise.all(
    MAP_YEARS.map(async (year) => {
      const file = join(MAPS, `world_${year}.geojson`)
      if (!existsSync(file)) {
        const response = await fetch(`https://raw.githubusercontent.com/aourednik/historical-basemaps/${BASEMAPS}/geojson/world_${year}.geojson`)
        if (!response.ok) throw new Error(`historical-basemaps ${year}: ${response.status}`)
        writeFileSync(file, await response.text())
      }
      return JSON.parse(readFileSync(file, 'utf8')).features
    })
  )
  // An outline that's the same on the next map is one that lasted.
  const states = []
  let before = new Map()
  maps.forEach((features, i) => {
    const now = new Map()
    for (const { properties, geometry } of features) {
      const name = properties.NAME?.trim()
      if (!name || NOT_NAMES.has(name) || !geometry?.type.endsWith('Polygon')) continue
      const key = name + JSON.stringify(geometry.coordinates)
      if (now.has(key)) continue
      const to = (MAP_YEARS[i + 1] ?? MAPS_END) - 1
      const state = before.get(key) ?? { name, from: MAP_YEARS[i], geometry }
      state.to = to
      if (!before.has(key)) states.push(state)
      now.set(key, state)
    }
    before = now
  })
  return states
}

const boxOf = (polygons) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [ring] of polygons)
    for (const [x, y] of ring) {
      if (x < box[0]) box[0] = x
      if (y < box[1]) box[1] = y
      if (x > box[2]) box[2] = x
      if (y > box[3]) box[3] = y
    }
  return box
}
const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

function cut({ i, grid, over }) {
  if (over.length === 0) return { i, polygons: grid }
  for (const lib of [polygonClipping, polyclip]) {
    try {
      return { i, polygons: lib.difference(grid, ...over) }
    } catch {}
  }
  return { i, failed: true, polygons: [] }
}

if (!isMainThread && workerData?.fill) parentPort.postMessage(workerData.fill.map(cut))

async function cutAll(jobs) {
  const count = Math.max(1, Math.min(3, availableParallelism() - 2))
  jobs.sort((a, b) => b.over.flat(3).length - a.over.flat(3).length)
  const shares = Array.from({ length: count }, (_, k) => jobs.filter((_, j) => j % count === k))
  const done = await Promise.all(shares.map((share) => new Promise((resolve, reject) => new Worker(fileURLToPath(import.meta.url), { workerData: { fill: share } }).once('message', resolve).once('error', reject))))
  return done.flat()
}

// `entries` are build-borders.mjs's, their `grid` in the tiles' own pixels, `width` of them round the world.
export async function fillBlanks(entries, states, source, { width, lon, lat, fromYear }) {
  const x = (at) => Math.round(((at + 180) / 360) * width)
  const y = (at) => Math.round(((1 - Math.asinh(Math.tan((Math.max(-85, Math.min(85, at)) * Math.PI) / 180)) / Math.PI) / 2) * width)
  const taken = new Map()
  entries.forEach((entry, i) => {
    for (const cell of cellsOf(entry.grid.map((polygon) => polygon.map((ring) => ring.map(([a, b]) => [lon(a), lat(b)]))))) {
      const here = taken.get(cell)
      if (here) here.push(i)
      else taken.set(cell, [i])
    }
  })

  const wanted = []
  states.forEach((state, index) => {
    const [from, to] = [Math.max(state.from, fromYear), state.to + 1]
    let cells = cellsOf(polygonsOf(state.geometry))
    if (cells.length === 0) {
      const box = boxOf(polygonsOf(state.geometry))
      cells = [Math.floor(((box[1] + box[3]) / 2 + 90) / CELL) * COLS + Math.floor(((box[0] + box[2]) / 2 + 180) / CELL)]
    }
    const others = new Set(cells.flatMap((cell) => taken.get(cell) ?? []).filter((i) => entries[i].s < to && entries[i].e > from))
    // Whole years, as the slider has them: a year is shown as it was at its middle.
    const turns = new Set([from, to])
    for (const i of others) for (const at of [entries[i].s, entries[i].e]) if (at > from && at < to) turns.add(Math.ceil(at - 0.5))
    const years = [...turns].filter((at) => at >= from && at <= to).sort((a, b) => a - b)
    let last = null
    for (let k = 0; k + 1 < years.length; k++) {
      const at = years[k] + 0.5
      const blank = cells.filter((cell) => !taken.get(cell)?.some((i) => entries[i].s <= at && entries[i].e > at))
      const key = blank.join()
      if (last && last.key === key && last.e === years[k]) {
        last.e = years[k + 1]
        continue
      }
      last = null
      if (blank.length === 0) continue
      const km2 = (list) => list.reduce((sum, cell) => sum + cellKm2(Math.floor(cell / COLS)), 0)
      const whole = km2(blank) / km2(cells) >= MOSTLY_BLANK
      // The middles of blank 3 by 3 blocks: a strip along a frontier has none.
      const set = new Set(blank)
      const cores = whole ? [] : blank.filter((cell) => [-1, 0, 1].every((r) => [-1, 0, 1].every((c) => set.has(cell + r * COLS + c))))
      if (!whole && cores.length === 0) continue
      last = { key, index, s: years[k], e: years[k + 1], at, whole }
      wanted.push(last)
    }
  })
  console.log(`Source ${source}: ${new Set(wanted.map((one) => one.index)).size} of ${states.length} outlines reach blank land, in ${wanted.length} versions`)

  // Simplified together, so neighbors still share their borders.
  const used = [...new Set(wanted.map((one) => one.index))]
  const topo = topology({ states: { type: 'FeatureCollection', features: used.map((index) => ({ type: 'Feature', properties: {}, geometry: states[index].geometry })) } }, 1e5)
  const drawn = new Map(feature(simplify(presimplify(topo), SIMPLIFY), 'states').features.map(({ geometry }, i) => [used[i], geometry ? polygonsOf(geometry).map((polygon) => polygon.map((ring) => ring.map(([a, b]) => [x(a), y(b)]))) : []]))
  const boxes = entries.map((entry) => boxOf(entry.grid))
  const jobs = wanted.flatMap(({ index, at }, i) => {
    const grid = drawn.get(index)
    if (grid.length === 0) return []
    const box = boxOf(grid)
    return [{ i, grid, over: entries.flatMap((entry, j) => (entry.s <= at && entry.e > at && meet(box, boxes[j]) ? [entry.grid] : [])) }]
  })
  const cutOut = await cutAll(jobs)
  console.log(`Source ${source}: ${cutOut.filter((one) => one.failed).length} couldn't be cut and were left out`)

  const km2 = ([ring]) =>
    Math.abs(
      ring.reduce((sum, p, i) => {
        const q = ring[(i + 1) % ring.length]
        const flat = ([a, b]) => [lon(a) * Math.cos((lat(b) * Math.PI) / 180) * KM, lat(b) * KM]
        const [a, b] = [flat(p), flat(q)]
        return sum + a[0] * b[1] - b[0] * a[1]
      }, 0)
    ) / 2
  const pixels = ([ring]) => Math.abs(ring.reduce((sum, [a, b], i) => sum + a * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * b, 0)) / 2
  return cutOut.flatMap(({ i, polygons }) => {
    const { index, s, e, whole } = wanted[i]
    const sized = polygons.map((polygon) => ({ polygon, size: km2(polygon) })).sort((a, b) => b.size - a.size)
    const kept = sized.filter(({ polygon, size }, k) => {
      if (whole) return k === 0 || size >= SPECK_KM2
      if (size < BIG_KM2) return false
      const cells = new Set(cellsOf([polygon.map((ring) => ring.map(([a, b]) => [lon(a), lat(b)]))]))
      return [...cells].some((cell) => [-1, 0, 1].every((r) => [-1, 0, 1].every((c) => cells.has(cell + r * COLS + c))))
    })
    if (kept.length === 0) return []
    const state = states[index]
    const at = polylabel(kept[0].polygon, 2)
    return [{ grid: kept.map((one) => one.polygon), n: state.name, s, e, from: String(state.from), to: String(state.to), a: pixels(kept[0].polygon), at: [lon(at[0]), lat(at[1])].map((v) => +v.toFixed(2)), x: source, q: state.q }]
  })
}
