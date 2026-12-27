import { loadShoreFile } from './loadFile'
import { bytesOf, reader, readyTaps } from './tapped'
import type { BorderFile } from './territories'

// The world's shore in short pieces (scripts/build-shore.mjs): the middle of each, in parts of a degree, and the way inland from it,
// with a mark on small islands.
export type ShoreFile = { credit: string; count: number; grid: number; middles: string }
// Numbers in stretches, each as its first and the one past its last, for a filter on the map (inRuns).
export type Runs = number[]
// The white line round a place: its pieces of the shore, its borders far from any sea, and those near it, which go under the
// water so that they stop where it starts.
export type Outline = { shore: Runs; inland: Runs; coastal: Runs }

const KM = 111.2
// How far inland of a piece a place is looked for, in km, as its outline is only good to about 5.
const INLAND = [1, 4, 9]
// Within this much of the shore, in km, a border may reach the sea, or lie out in it.
const COASTAL = 20
// And within this much inland, one no one else has is the place's own rough coast.
const ROUGH = 12
// As scripts/pack.mjs has it.
const STRETCH = 8
// The rows a place is looked up by, to a degree.
const ROWS = 50
// How far from the shore of a small island is out at sea, in km.
const OFF_ISLAND = 10
// How far off the shore is looked for, in degrees.
const FAR = 6

type Shore = { x: Float32Array; y: Float32Array; east: Float32Array; north: Float32Array; small: Uint8Array; starts: Uint32Array; order: Uint32Array; far: Map<number, number> }

const cellOf = (lon: number, lat: number) => Math.min(179, Math.max(0, Math.floor(lat + 90))) * 360 + ((Math.floor(lon + 180) + 720) % 360)

function unpack({ count, grid, middles }: ShoreFile): Shore {
  const bytes = bytesOf(middles)
  const { signed, byte } = reader(bytes)
  const [x, y, east, north] = [new Float32Array(count), new Float32Array(count), new Float32Array(count), new Float32Array(count)]
  const small = new Uint8Array(count)
  // The pieces in each square degree, one after another.
  const starts = new Uint32Array(360 * 180 + 1)
  let [atX, atY] = [0, 0]
  for (let i = 0; i < count; i++) {
    x[i] = (atX += signed()) / grid
    y[i] = (atY += signed()) / grid
    const way = byte()
    small[i] = way >> 7
    const turn = ((way & 127) / 64) * Math.PI
    east[i] = Math.cos(turn)
    north[i] = Math.sin(turn)
    starts[cellOf(x[i], y[i]) + 1]++
  }
  for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1]
  const next = starts.slice()
  const order = new Uint32Array(count)
  for (let i = 0; i < count; i++) order[next[cellOf(x[i], y[i])]++] = i
  return { x, y, east, north, small, starts, order, far: new Map() }
}

let shore: Promise<Shore> | undefined
// Read and unpacked once.
export const loadShore = () => (shore ??= loadShoreFile().then(unpack))

const shrinkAt = (lat: number) => Math.max(0.05, Math.cos((lat * Math.PI) / 180))

// How far a spot is from the shore in km, less than 0 out at sea.
function fromShore({ x, y, east, north, small, starts, order, far }: Shore, lon: number, lat: number): number {
  const shrink = shrinkAt(lat)
  const own = cellOf(lon, lat)
  // The same all over a square with no shore in it or beside it.
  const known = far.get(own)
  if (known !== undefined) return known
  let nearest = Infinity
  let side = 1
  let isFar = false
  for (let ring = 0; ring <= FAR; ring++) {
    if (ring === 2) isFar = nearest === Infinity
    // A nearer one can't be in this ring or past it.
    if (nearest <= Math.max(0, ring - 1) * KM * shrink) break
    for (let row = -ring; row <= ring; row++) {
      if (lat + row < -90 || lat + row >= 90) continue
      for (let column = -ring; column <= ring; column += Math.abs(row) === ring ? 1 : Math.max(1, 2 * ring)) {
        const cell = cellOf(lon + column, lat + row)
        for (let at = starts[cell]; at < starts[cell + 1]; at++) {
          const i = order[at]
          let dx = lon - x[i]
          if (dx > 180) dx -= 360
          else if (dx < -180) dx += 360
          dx *= shrink
          const dy = lat - y[i]
          const away = Math.hypot(dx, dy) * KM
          if (away < nearest) {
            nearest = away
            side = dx * east[i] + dy * north[i] < 0 || (small[i] && away > OFF_ISLAND) ? -1 : 1
          }
        }
      }
    }
  }
  if (isFar) far.set(own, nearest * side)
  return nearest * side
}

// A test for whether a spot is in a place, quick for many spots: for each row, where it crosses the place's borders.
function insideOf(file: BorderFile, arcs: readonly number[]) {
  const { x, y, starts } = readyTaps(file)
  const { scale, translate } = file.transform
  const rows = new Map<number, number[]>()
  let [west, east, south, north] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const arc of arcs) {
    for (let i = starts[arc]; i < starts[arc + 1]; i++) {
      const [toX, toY] = [x[i] * scale[0] + translate[0], y[i] * scale[1] + translate[1]]
      west = Math.min(west, toX)
      east = Math.max(east, toX)
      south = Math.min(south, toY)
      north = Math.max(north, toY)
      if (i === starts[arc]) continue
      const [fromX, fromY] = [x[i - 1] * scale[0] + translate[0], y[i - 1] * scale[1] + translate[1]]
      const [low, high] = fromY < toY ? [fromY, toY] : [toY, fromY]
      for (let row = Math.ceil(low * ROWS - 0.5); (row + 0.5) / ROWS < high; row++) {
        const at = fromX + (((row + 0.5) / ROWS - fromY) / (toY - fromY)) * (toX - fromX)
        const crossings = rows.get(row)
        if (crossings) crossings.push(at)
        else rows.set(row, [at])
      }
    }
  }
  const holds = (lon: number, lat: number) => {
    let inside = false
    for (const at of rows.get(Math.floor(lat * ROWS)) ?? []) if (at > lon) inside = !inside
    return inside
  }
  return { west, east, south, north, holds }
}

// The shared borders of a place, and for each how many of the places shown it's in.
function sharedOf(file: BorderFile, index: number, shown: readonly number[]) {
  const { rings } = readyTaps(file)
  const { next, signed } = reader(rings)
  const isShown = new Set(shown)
  const uses = new Uint8Array(file.count)
  const own: number[] = []
  for (let i = 0; i < file.territories.length; i++) {
    const isOne = i === index
    const counts = isOne || isShown.has(i)
    let line = 0
    for (let left = next(); left > 0; left--) {
      line += signed()
      if (isOne) own.push(line)
      if (counts) uses[line]++
    }
  }
  return { own, uses }
}

const add = (runs: Runs, i: number) => {
  if (runs.at(-1) === i) runs[runs.length - 1] = i + 1
  else runs.push(i, i + 1)
}

const firsts = new WeakMap<BorderFile, Uint32Array>()
// The number of each shared border's first stretch.
function firstsOf(file: BorderFile): Uint32Array {
  const kept = firsts.get(file)
  if (kept) return kept
  const { starts } = readyTaps(file)
  const list = new Uint32Array(file.count + 1)
  for (let i = 0; i < file.count; i++) list[i + 1] = list[i] + Math.max(1, Math.ceil((starts[i + 1] - starts[i] - 1) / STRETCH))
  firsts.set(file, list)
  return list
}

// The place's own shore, which doesn't change with the years.
function shoreOf(shore: Shore, file: BorderFile, own: readonly number[]): Runs {
  const { west, east, south, north, holds } = insideOf(file, own)
  const runs: Runs = []
  const room = 0.1
  for (let i = 0; i < shore.x.length; i++) {
    const [lon, lat] = [shore.x[i], shore.y[i]]
    if (lat < south - room || lat > north + room) continue
    const shrink = shrinkAt(lat)
    if (lon < west - room / shrink || lon > east + room / shrink) continue
    if (INLAND.some((km) => holds(lon + (shore.east[i] * km) / KM / shrink, lat + (shore.north[i] * km) / KM))) add(runs, i)
  }
  return runs
}

const kept = new WeakMap<BorderFile, { index: number; shore: Runs; off: Map<number, number> }>()

export function outlineOf(shore: Shore, file: BorderFile, index: number, shown: readonly number[]): Outline {
  const { own, uses } = sharedOf(file, index, shown)
  const last = kept.get(file)
  const one = last?.index === index ? last : { index, shore: shoreOf(shore, file, own), off: new Map<number, number>() }
  kept.set(file, one)
  const { x, y, starts } = readyTaps(file)
  const { scale, translate } = file.transform
  const first = firstsOf(file)
  const [inland, coastal]: Runs[] = [[], []]
  for (const arc of [...new Set(own)].sort((a, b) => a - b)) {
    for (let i = first[arc]; i < first[arc + 1]; i++) {
      let off = one.off.get(i)
      if (off === undefined) {
        const from = starts[arc] + (i - first[arc]) * STRETCH
        const middle = (from + Math.min(from + STRETCH, starts[arc + 1] - 1)) / 2
        const [a, b] = [Math.floor(middle), Math.ceil(middle)]
        off = fromShore(shore, ((x[a] + x[b]) / 2) * scale[0] + translate[0], ((y[a] + y[b]) / 2) * scale[1] + translate[1])
        one.off.set(i, off)
      }
      if (off > COASTAL) add(inland, i)
      else if (off > ROUGH || (off > -COASTAL && uses[arc] > 1)) add(coastal, i)
    }
  }
  return { shore: one.shore, inland, coastal }
}

// Whether a feature's number is in these.
export const inRuns = (runs: Runs) => (runs.length === 0 ? ['==', ['get', 'i'], -1] : ['==', ['step', ['get', 'i'], 0, ...runs.flatMap((at, i) => [at, 1 - (i % 2)])], 1]) as never
