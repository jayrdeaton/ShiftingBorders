import { loadShoreFile } from './loadFile'
import { type Job, jobOf, type Steps } from './steps'
import { bytesOf, ownLines, reader, readyTaps } from './tapped'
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
// How many pieces of the shore are gone through before a yield, and how many stretches of a border.
const PIECES = 1024
const STRETCHES = 32

type Shore = { x: Float32Array; y: Float32Array; east: Float32Array; north: Float32Array; small: Uint8Array; starts: Uint32Array; order: Uint32Array; far: Map<number, number> }

const cellOf = (lon: number, lat: number) => Math.min(179, Math.max(0, Math.floor(lat + 90))) * 360 + ((Math.floor(lon + 180) + 720) % 360)

function* unpack({ count, grid, middles }: ShoreFile): Steps<Shore> {
  const bytes = yield* bytesOf(middles)
  const { signed, byte } = reader(bytes)
  const [x, y, east, north] = [new Float32Array(count), new Float32Array(count), new Float32Array(count), new Float32Array(count)]
  const small = new Uint8Array(count)
  // The pieces in each square degree, one after another.
  const starts = new Uint32Array(360 * 180 + 1)
  // Every way inland there is.
  const turns = Array.from({ length: 128 }, (_, way) => (way / 64) * Math.PI)
  const [cos, sin] = [turns.map(Math.cos), turns.map(Math.sin)]
  let [atX, atY] = [0, 0]
  for (let i = 0; i < count; i++) {
    x[i] = (atX += signed()) / grid
    y[i] = (atY += signed()) / grid
    const way = byte()
    small[i] = way >> 7
    east[i] = cos[way & 127]
    north[i] = sin[way & 127]
    starts[cellOf(x[i], y[i]) + 1]++
    if (i % PIECES === 0) yield
  }
  for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1]
  const next = starts.slice()
  const order = new Uint32Array(count)
  for (let i = 0; i < count; i++) {
    order[next[cellOf(x[i], y[i])]++] = i
    if (i % PIECES === 0) yield
  }
  return { x, y, east, north, small, starts, order, far: new Map() }
}

let shore: Promise<Job<Shore>> | undefined
// Read once, to be unpacked.
export const loadShore = () => (shore ??= loadShoreFile().then((file) => jobOf(unpack(file))))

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
          const away = Math.sqrt(dx * dx + dy * dy) * KM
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
  for (const crossings of rows.values()) crossings.sort((a, b) => a - b)
  // Inside if there's an odd number of them east of it.
  const holds = (lon: number, lat: number) => {
    const crossings = rows.get(Math.floor(lat * ROWS))
    if (!crossings) return false
    let [from, to] = [0, crossings.length]
    while (from < to) {
      const middle = (from + to) >> 1
      if (crossings[middle] > lon) to = middle
      else from = middle + 1
    }
    return (crossings.length - from) % 2 === 1
  }
  return { west, east, south, north, holds }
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
function* shoreOf(shore: Shore, file: BorderFile, own: readonly number[]): Steps<Runs> {
  const { west, east, south, north, holds } = insideOf(file, own)
  yield
  const room = 0.1
  const isOwn = new Uint8Array(shore.x.length)
  let seen = 0
  const [from, to] = [Math.max(0, Math.floor(south - room + 90)), Math.min(179, Math.floor(north + room + 90))]
  for (let row = from; row <= to; row++) {
    // The room's widest in the row, and all the way round for a place by the 180th meridian.
    const wide = room / Math.min(shrinkAt(row - 90), shrinkAt(row - 89))
    const [first, last] = west - wide < -179 || east + wide > 179 ? [0, 359] : [Math.floor(west - wide + 180), Math.floor(east + wide + 180)]
    for (let at = shore.starts[row * 360 + first]; at < shore.starts[row * 360 + last + 1]; at++) {
      if (++seen % PIECES === 0) yield
      const i = shore.order[at]
      const [lon, lat] = [shore.x[i], shore.y[i]]
      if (lat < south - room || lat > north + room) continue
      const shrink = shrinkAt(lat)
      if (lon < west - room / shrink || lon > east + room / shrink) continue
      for (let at = 0; at < INLAND.length && !isOwn[i]; at++) if (holds(lon + (shore.east[i] * INLAND[at]) / KM / shrink, lat + (shore.north[i] * INLAND[at]) / KM)) isOwn[i] = 1
    }
  }
  const runs: Runs = []
  for (let i = 0; i < isOwn.length; i++) if (isOwn[i]) add(runs, i)
  return runs
}

const kept = new WeakMap<BorderFile, { index: number; shore: Runs; off: Map<number, number> }>()

export function* outlineOf(shore: Shore, file: BorderFile, index: number, shown: readonly number[]): Steps<Outline> {
  const lines = readyTaps(file)
  const own = ownLines(lines, index)
  const last = kept.get(file)
  const one = last?.index === index ? last : { index, shore: yield* shoreOf(shore, file, own), off: new Map<number, number>() }
  kept.set(file, one)
  // How many of the places shown a border is in, with this one.
  const counts = new Uint8Array(file.territories.length)
  for (const i of shown) counts[i] = 1
  counts[index] = 1
  const isShared = (arc: number) => {
    let uses = 0
    for (let i = lines.userStarts[arc]; i < lines.userStarts[arc + 1]; i++) uses += counts[lines.users[i]]
    return uses > 1
  }
  const { x, y, starts } = lines
  const { scale, translate } = file.transform
  const first = firstsOf(file)
  const [inland, coastal]: Runs[] = [[], []]
  let found = 0
  for (const arc of [...new Set(own)].sort((a, b) => a - b)) {
    for (let i = first[arc]; i < first[arc + 1]; i++) {
      let off = one.off.get(i)
      if (off === undefined) {
        const from = starts[arc] + (i - first[arc]) * STRETCH
        const middle = (from + Math.min(from + STRETCH, starts[arc + 1] - 1)) / 2
        const [a, b] = [Math.floor(middle), Math.ceil(middle)]
        off = fromShore(shore, ((x[a] + x[b]) / 2) * scale[0] + translate[0], ((y[a] + y[b]) / 2) * scale[1] + translate[1])
        one.off.set(i, off)
        if (++found % STRETCHES === 0) yield
      }
      if (off > COASTAL) add(inland, i)
      else if (off > ROUGH || (off > -COASTAL && isShared(arc))) add(coastal, i)
    }
  }
  return { shore: one.shore, inland, coastal }
}

// Whether a feature's number is in these.
export const inRuns = (runs: Runs) => (runs.length === 0 ? ['==', ['get', 'i'], -1] : ['==', ['step', ['get', 'i'], 0, ...runs.flatMap((at, i) => [at, 1 - (i % 2)])], 1]) as never
