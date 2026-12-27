import { type LonLat, type MercatorBounds, mercatorX, mercatorY } from '@tastic/map/geo'

import type { BorderFile } from './territories'

// How far off a part of an outline can be and still be fitted with the rest: by the largest one's size, or in degrees for small
// islands, which go on from one to the next.
const NEAR_SHARE = 0.4
const NEAR_DEGREES = 2
// The least of the largest part's size another is worth fitting at.
const SPECK = 0.005
// How many ways out from its middle a part's furthest points are found.
const WAYS = 16

export type Lines = { x: Int32Array; y: Int32Array; starts: Uint32Array; rings: Uint8Array }

export function bytesOf(text: string): Uint8Array {
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export function reader(bytes: Uint8Array) {
  let at = 0
  const next = () => {
    let value = 0
    let shift = 0
    let byte
    do {
      byte = bytes[at++]
      value |= (byte & 127) << shift
      shift += 7
    } while (byte > 127)
    return value
  }
  const signed = () => {
    const value = next()
    return value & 1 ? -((value + 1) >> 1) : value >> 1
  }
  return { next, signed, byte: () => bytes[at++] }
}

function unpack({ lines, count }: BorderFile): Omit<Lines, 'rings'> {
  const bytes = bytesOf(lines)
  // Two bytes a point at the least.
  const x = new Int32Array(bytes.length / 2)
  const y = new Int32Array(bytes.length / 2)
  const starts = new Uint32Array(count + 1)
  const { next, signed } = reader(bytes)
  let point = 0
  for (let line = 0; line < count; line++) {
    starts[line] = point
    const points = next()
    let [atX, atY] = [0, 0]
    for (let i = 0; i < points; i++, point++) {
      x[point] = atX += signed()
      y[point] = atY += signed()
    }
  }
  starts[count] = point
  return { x: x.slice(0, point), y: y.slice(0, point), starts }
}

const unpacked = new WeakMap<BorderFile, Lines>()

// Unpacks a file's borders, once: about 2 MB, where every outline drawn out took hundreds.
export function readyTaps(file: BorderFile): Lines {
  const kept = unpacked.get(file)
  if (kept) return kept
  const lines = { ...unpack(file), rings: bytesOf(file.rings) }
  unpacked.set(file, lines)
  return lines
}

// Every territory that ever held a spot, by its place in the list, which goes from the largest to the smallest. A line east from
// the spot crosses a territory's borders an odd number of times from inside it; each shared border is looked at once, for all.
export function holdersOf(file: BorderFile, [lon, lat]: LonLat): number[] {
  const { x, y, starts, rings } = readyTaps(file)
  const { scale, translate } = file.transform
  const [atX, atY] = [(lon - translate[0]) / scale[0], (lat - translate[1]) / scale[1]]
  const odd = new Uint8Array(file.count)
  for (let line = 0; line < file.count; line++) {
    for (let i = starts[line] + 1; i < starts[line + 1]; i++) {
      if (y[i - 1] > atY !== y[i] > atY && atX < x[i - 1] + ((atY - y[i - 1]) / (y[i] - y[i - 1])) * (x[i] - x[i - 1])) odd[line] ^= 1
    }
  }
  const { next, signed } = reader(rings)
  const holders: number[] = []
  for (let i = 0; i < file.territories.length; i++) {
    let inside = 0
    let line = 0
    for (let left = next(); left > 0; left--) {
      line += signed()
      inside ^= odd[line]
    }
    if (inside) holders.push(i)
  }
  return holders
}

type Box = { west: number; south: number; east: number; north: number }
// With the furthest points of its lines each way, as a box's own corners can be well off its land.
type Part = Box & { ends: LonLat[] }

const around = (a: Box, b: Box): Box => ({ west: Math.min(a.west, b.west), south: Math.min(a.south, b.south), east: Math.max(a.east, b.east), north: Math.max(a.north, b.north) })
// How much narrower a degree of longitude is there than at the equator.
const shrinkOf = ({ south, north }: Box) => Math.max(0.1, Math.cos((((south + north) / 2) * Math.PI) / 180))

const sizeOf = (box: Box) => (box.east - box.west) * (box.north - box.south) * shrinkOf(box)

// A box for each part of an outline. Lines that meet end to end are one part.
function partsOf(file: BorderFile, index: number): Part[] {
  const { x, y, starts, rings } = readyTaps(file)
  const { scale, translate } = file.transform
  const { next, signed } = reader(rings)
  for (let i = 0; i < index; i++) for (let left = next(); left > 0; left--) next()
  const boxes: Part[] = []
  const lonLat = (i: number): LonLat => [x[i] * scale[0] + translate[0], y[i] * scale[1] + translate[1]]
  const into: number[] = []
  const partAt = new Map<number, number>()
  const rootOf = (part: number) => {
    while (into[part] !== part) part = into[part]
    return part
  }
  let line = 0
  for (let left = next(); left > 0; left--) {
    line += signed()
    const [first, last] = [starts[line], starts[line + 1] - 1]
    let [west, east, south, north] = [first, first, first, first]
    for (let i = first + 1; i <= last; i++) {
      if (x[i] < x[west]) west = i
      else if (x[i] > x[east]) east = i
      if (y[i] < y[south]) south = i
      else if (y[i] > y[north]) north = i
    }
    const ends = [west, south, east, north].map(lonLat)
    const part = boxes.push({ west: ends[0][0], south: ends[1][1], east: ends[2][0], north: ends[3][1], ends }) - 1
    into.push(part)
    for (const end of [first, last]) {
      const spot = x[end] * 2 ** 24 + y[end]
      const met = partAt.get(spot)
      if (met === undefined) partAt.set(spot, part)
      else {
        const [a, b] = [rootOf(met), rootOf(part)]
        if (a !== b) {
          const { ends } = boxes[a]
          for (const each of boxes[b].ends) ends.push(each)
          boxes[a] = { ...around(boxes[a], boxes[b]), ends }
        }
        into[b] = a
      }
    }
  }
  return boxes.filter((_, part) => into[part] === part)
}

// A part and those about it, over the 180th meridian too.
function withNear(start: Box, parts: readonly Box[]): Box {
  const shrink = shrinkOf(start)
  const room = Math.max(NEAR_DEGREES, NEAR_SHARE * Math.max((start.east - start.west) * shrink, start.north - start.south))
  let box = start
  const isSmall = room === NEAR_DEGREES
  let others = parts.filter((part) => part !== start && (isSmall || sizeOf(part) > sizeOf(start) * SPECK))
  for (let isMore = true; isMore;) {
    const from = box
    others = others.filter((part) => {
      const turn = 360 * Math.round((from.west + from.east - part.west - part.east) / 720)
      const turned = { ...part, west: part.west + turn, east: part.east + turn }
      if (turned.west < from.west - room / shrink || turned.east > from.east + room / shrink || part.south < from.south - room || part.north > from.north + room) return true
      box = around(box, turned)
      return false
    })
    isMore = isSmall && box !== from
  }
  return box
}

// The furthest of a part's points each way.
function furthest({ ends }: Part): LonLat[] {
  const found = new Set<LonLat>()
  for (let way = 0; way < WAYS; way++) {
    const [across, up] = [Math.cos((2 * Math.PI * way) / WAYS), Math.sin((2 * Math.PI * way) / WAYS)]
    let far = ends[0]
    for (const end of ends) if (end[0] * across + end[1] * up > far[0] * across + far[1] * up) far = end
    found.add(far)
  }
  return [...found]
}

// The smallest box about them all, whichever way round the world that is.
function aroundAll(boxes: readonly Box[]): Box {
  const turned = boxes
    .map((box) => {
      const turn = 360 * Math.floor((box.west + 180) / 360)
      return { ...box, west: box.west - turn, east: box.east - turn }
    })
    .sort((a, b) => a.west - b.west)
  // It starts after the widest gap.
  let reach = Math.max(...turned.map(({ east }) => east)) - 360
  let [west, east, widest] = [turned[0].west, reach + 360, turned[0].west - reach]
  reach = turned[0].east
  for (const box of turned) {
    if (box.west - reach > widest) [west, east, widest] = [box.west, reach + 360, box.west - reach]
    reach = Math.max(reach, box.east)
  }
  return { west, east, south: Math.min(...boxes.map(({ south }) => south)), north: Math.max(...boxes.map(({ north }) => north)) }
}

const boundsOf = ({ west, south, east, north }: Box): MercatorBounds => ({ minX: mercatorX(west), maxX: mercatorX(east), minY: mercatorY(north), maxY: mercatorY(south) })

export type Extent = { box: MercatorBounds; whole: MercatorBounds | null; ends: LonLat[] }

// What to fit the map to for an outline. `box` is about its largest part and those near it, or if the spot isn't there, the part it's
// in: so not the United States with Alaska, but Alaska if that's where the tap was. `whole` is about every part but the specks, or null
// if that's no more than `box`, and `ends` are the furthest points of those parts, which are all in sight when it is.
export function extentOf(file: BorderFile, index: number, [lon, lat]: LonLat): Extent | null {
  const parts = partsOf(file, index).sort((a, b) => sizeOf(b) - sizeOf(a))
  if (parts.length === 0) return null
  const holds = ({ west, south, east, north }: Box) => lat >= south && lat <= north && [lon - 360, lon, lon + 360].some((at) => at >= west && at <= east)
  const most = withNear(parts[0], parts)
  const tapped = holds(most) ? undefined : parts.findLast(holds)
  const box = tapped ? withNear(tapped, parts) : most
  const counted = parts.filter((part) => sizeOf(part) > sizeOf(parts[0]) * SPECK)
  const isIn = (part: Box) => part.south >= box.south && part.north <= box.north && [-360, 0, 360].some((turn) => part.west + turn >= box.west && part.east + turn <= box.east)
  return { box: boundsOf(box), whole: counted.every(isIn) ? null : boundsOf(aroundAll([box, ...counted])), ends: counted.flatMap(furthest) }
}
