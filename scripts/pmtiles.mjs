// Writes map tiles as one file, for pack.mjs and build-shore.mjs.
import { gzipSync } from 'node:zlib'

// A reader looks for the header and the directory in the file's first 16 KB.
const MOST_ROOT = 16384 - 127

// A step either way as a number from 0, small for a small one.
export const zigzag = (value) => (value < 0 ? -value * 2 - 1 : value * 2)

export function varint(out, value) {
  while (value > 127) {
    out.push((value % 128) | 128)
    value = Math.floor(value / 128)
  }
  out.push(value)
}

// PMTiles' order: along a Hilbert curve, a zoom after another.
export function tileId(z, x, y) {
  let id = (4 ** z - 1) / 3
  for (let side = 2 ** (z - 1); side >= 1; side /= 2) {
    const [right, down] = [(x & side) > 0 ? 1 : 0, (y & side) > 0 ? 1 : 0]
    id += side * side * ((3 * right) ^ down)
    if (down === 0) {
      if (right === 1) [x, y] = [side - 1 - (x & (side - 1)), side - 1 - (y & (side - 1))]
      ;[x, y] = [y, x]
    }
  }
  return id
}

// https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md, with the one directory it needs.
export function pmtiles(tiles, maxZoom, metadata) {
  tiles.sort((a, b) => a.id - b.id)
  const directory = []
  varint(directory, tiles.length)
  tiles.forEach(({ id }, i) => varint(directory, id - (tiles[i - 1]?.id ?? 0)))
  tiles.forEach(() => varint(directory, 1))
  tiles.forEach(({ data }) => varint(directory, data.length))
  tiles.forEach((_, i) => varint(directory, i === 0 ? 1 : 0))
  const root = gzipSync(Buffer.from(directory), { level: 9 })
  if (root.length > MOST_ROOT) throw new Error(`Too many tiles for one directory: ${root.length} bytes`)
  const about = gzipSync(JSON.stringify(metadata))
  const header = Buffer.alloc(127)
  header.write('PMTiles', 0)
  header[7] = 3
  const data = Buffer.concat(tiles.map((tile) => tile.data))
  const [rootAt, aboutAt] = [127, 127 + root.length]
  const dataAt = aboutAt + about.length
  ;[rootAt, root.length, aboutAt, about.length, dataAt, 0, dataAt, data.length, tiles.length, tiles.length, tiles.length].forEach((value, i) => header.writeBigUInt64LE(BigInt(value), 8 + i * 8))
  header.set([1, 2, 2, 1, 0, maxZoom], 96)
  ;[-180, -85, 180, 85].forEach((value, i) => header.writeInt32LE(value * 1e7, 102 + i * 4))
  return Buffer.concat([header, root, about, data])
}
