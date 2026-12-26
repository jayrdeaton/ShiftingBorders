import type { LonLat } from '@tastic/map/geo'

import type { BorderFile } from './territories'

type Lines = { x: Int32Array; y: Int32Array; starts: Uint32Array; rings: Uint8Array }

function bytesOf(text: string): Uint8Array {
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

function reader(bytes: Uint8Array) {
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
  return { next, signed }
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
