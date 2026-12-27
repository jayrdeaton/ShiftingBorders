// Gives each spot of land to one place at a time. Some are mapped twice, as a place of their own and as a part of a larger one: the
// Aden Protectorate was in the British Raj's outline too, and the Philippines in the United States'. Both were drawn, one over the
// other, and the larger lit up in two colors. The smaller has it, as it's the one a tap opens, and is cut out of the larger, which so
// has an outline for each time that changes.
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

import * as polyclip from 'polyclip-ts'
import polygonClipping from 'polygon-clipping'
import polylabel from 'polylabel'

// The first year on the slider and the last. A year is shown as it was at its middle.
const LAST_YEAR = new Date().getFullYear()
// How many of the grid's cells two have to share, to not only be a border drawn two ways.
const LEAST_CELLS = 2
// What's left of a border drawn two ways is thinner than this many of the tiles' pixels, about a kilometer each at the equator.
const THIN = 4
// Less of a place than this left isn't one: it was mapped twice.
const LEAST_LEFT = 0.03
// A change in less than this much of a place isn't one of its borders to the drawer, which would date the United States' by a reservation's.
const LEAST_CHANGE = 0.02

const areaOf = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2
const lengthOf = (ring) => ring.reduce((sum, [x, y], i) => sum + Math.hypot(ring[(i + 1) % ring.length][0] - x, ring[(i + 1) % ring.length][1] - y), 0)
const sizeOf = ([outer, ...holes]) => areaOf(outer) - holes.reduce((sum, hole) => sum + areaOf(hole), 0)
const total = (polygons) => polygons.reduce((sum, polygon) => sum + sizeOf(polygon), 0)

function isInside(polygons, [x, y]) {
  let inside = false
  for (const polygon of polygons) for (const ring of polygon) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > y !== ring[j][1] > y && x < ring[j][0] + ((y - ring[j][1]) / (ring[i][1] - ring[j][1])) * (ring[i][0] - ring[j][0])) inside = !inside
  return inside
}

function cut({ id, grid, over }) {
  for (const lib of [polygonClipping, polyclip]) {
    try {
      // Its own small islands stay, however thin.
      const own = new Set(grid.map(([outer]) => areaOf(outer)))
      const left = lib.difference(grid, ...over).filter((polygon) => own.has(areaOf(polygon[0])) || (2 * sizeOf(polygon)) / lengthOf(polygon[0]) >= THIN)
      return { id, polygons: total(left) < LEAST_LEFT * total(grid) ? [] : left }
    } catch {}
  }
  return { id, polygons: grid, failed: true }
}

if (!isMainThread && workerData?.overlaps) parentPort.postMessage(workerData.overlaps.map(cut))

async function cutAll(jobs) {
  const count = Math.max(1, Math.min(4, availableParallelism() - 2))
  jobs.sort((a, b) => b.grid.flat(2).length + b.over.flat(3).length - a.grid.flat(2).length - a.over.flat(3).length)
  const shares = Array.from({ length: count }, (_, k) => jobs.filter((_, j) => j % count === k))
  const done = await Promise.all(shares.map((share) => new Promise((resolve, reject) => new Worker(fileURLToPath(import.meta.url), { workerData: { overlaps: share } }).once('message', resolve).once('error', reject))))
  return done.flat()
}

const boxOf = (polygons) => {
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
const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

// `cellsOf` gives the cells of a grid over the world whose middles are in an entry's outline.
export async function oneEach(entries, cellsOf, { lon, lat, fromYear }) {
  // Largest first, as they're drawn.
  const list = [...entries].sort((a, b) => b.a - a.a)
  const boxes = list.map(({ grid }) => boxOf(grid))
  const sizes = list.map(({ grid }) => total(grid))
  const spots = list.map(({ grid }) =>
    polylabel(
      grid.reduce((a, b) => (areaOf(b[0]) > areaOf(a[0]) ? b : a)),
      2
    )
  )
  const shared = list.map(() => new Map())
  const cells = list.map(cellsOf)
  const holders = new Map()
  list.forEach((entry, i) => {
    for (const cell of cells[i]) {
      const here = holders.get(cell) ?? []
      for (const larger of here) if (list[larger].s < entry.e && entry.s < list[larger].e) shared[larger].set(i, (shared[larger].get(i) ?? 0) + 1)
      holders.set(cell, [...here, i])
    }
  })
  const over = list.map((one, i) => list.flatMap((other, j) => (j > i && one.s < other.e && other.s < one.e && meet(boxes[i], boxes[j]) && ((shared[i].get(j) ?? 0) >= LEAST_CELLS || isInside(one.grid, spots[j])) ? [j] : [])))

  // How much of one another has.
  const shareOf = (i, j) => (shared[i].has(j) ? shared[i].get(j) / cells[i].length : sizes[j] / sizes[i])
  // The years it's shown with the same ones cut out of it.
  const turns = []
  const jobs = []
  list.forEach((one, i) => {
    if (over[i].length === 0) return
    let last = null
    for (let year = Math.max(fromYear, Math.ceil(one.s - 0.5)); year <= LAST_YEAR && year + 0.5 < one.e; year++) {
      const at = year + 0.5
      const now = over[i].filter((j) => list[j].s <= at && list[j].e > at)
      const key = now.join()
      if (last?.key === key) continue
      // The day it changed, as the one that began or ended then has it.
      const change =
        last &&
        [...now, ...last.now]
          .flatMap((j) => [
            { on: list[j].s, date: list[j].from },
            { on: list[j].e, date: list[j].to }
          ])
          .filter(({ on, date }) => date && on > at - 1 && on <= at)
          .sort((a, b) => a.on - b.on)[0]
      const changed = last && [...now.filter((j) => !last.now.includes(j)), ...last.now.filter((j) => !now.includes(j))].reduce((sum, j) => sum + shareOf(i, j), 0)
      const isNew = !last || changed >= LEAST_CHANGE
      last = { id: turns.length, i, key, now, isNew, s: change?.on ?? (last ? at : one.s), from: change?.date ?? (last ? String(year) : one.from) }
      turns.push(last)
      if (now.length) jobs.push({ id: last.id, grid: one.grid, over: now.map((j) => list[j].grid) })
    }
  })
  const done = new Map((await cutAll(jobs)).map((one) => [one.id, one]))
  const result = list.flatMap((one, i) => {
    const own = turns.filter((turn) => turn.i === i)
    if (!own.some(({ now }) => now.length)) return [one]
    return own.flatMap(({ id, now, s }, k) => {
      const next = own.slice(k + 1).find(({ isNew }) => isNew)
      const when = { s, e: own[k + 1]?.s ?? one.e, from: own.slice(0, k + 1).findLast(({ isNew }) => isNew).from, to: next ? next.from : one.to }
      if (now.length === 0) return [{ ...one, ...when }]
      const { polygons } = done.get(id)
      if (polygons.length === 0) return []
      const largest = polygons.reduce((a, b) => (areaOf(b[0]) > areaOf(a[0]) ? b : a))
      // Its name stays where it was while that's still its own.
      const spot = isInside([largest], spots[i]) ? null : polylabel(largest, 2)
      return [{ ...one, ...when, grid: polygons, a: areaOf(largest[0]), ...(spot ? { at: [lon(spot[0]), lat(spot[1])].map((v) => +v.toFixed(2)) } : {}) }]
    })
  })
  const isCut = over.filter((some) => some.length).length
  console.log(`${isCut} outlines lay under others, ${jobs.length} cuts, ${[...done.values()].filter(({ failed }) => failed).length} couldn't be made: ${entries.length} outlines are now ${result.length}`)
  return result
}
