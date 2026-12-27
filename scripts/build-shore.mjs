// Builds assets/shore.db and public/shore.json: the world's shore in short numbered pieces, for the white line round a place that's
// picked (src/shoreline.ts). It's OpenStreetMap's, as the map underneath is, so the line runs along the shore that's drawn, which
// the borders are too rough for. OpenStreetMap's license (ODbL) isn't the borders', so nothing of theirs goes in these files: which
// pieces are whose is worked out in the app.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'

import { pmtiles, tileId, varint, zigzag } from './pmtiles.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const KEPT = join(ROOT, '.shore')
// Simplified for the zooms the app has. About 24 MB, kept in .shore: delete it to have a newer one.
const SOURCE = 'https://osmdata.openstreetmap.de/download/simplified-land-polygons-complete-3857.zip'
const NAME = 'simplified_land_polygons.shp'
const MAX_ZOOM = 5
const EXTENT = 4096
const BUFFER = 64
// How far the shore may be simplified, in a tile's units: 8 of them are a point on the screen, or at the nearest the map comes, 1.
const TOLERANCE = 4
const LAST_TOLERANCE = 2
// How long a piece is, and the least round an island may be, in km.
const PIECE_KM = 10
const LEAST_KM = 6
// An island less round than this has no land far from its shore, which its few pieces can't tell the app.
const SMALL_KM = 60
// Far out, where a piece is under a point long, this many go as one, under the number of the first.
const TOGETHER = [32, 16, 8, 4, 2]
// In parts of a degree.
const GRID = 100
const HALF = 20037508.342789244
const RADIANS = Math.PI / 180
const KM = 111.2

const zip = join(KEPT, 'land.zip')
if (!existsSync(zip)) {
  mkdirSync(KEPT, { recursive: true })
  const response = await fetch(SOURCE)
  if (!response.ok) throw new Error(`The shore: ${response.status}`)
  writeFileSync(zip, Buffer.from(await response.arrayBuffer()))
}
const shp = execFileSync('unzip', ['-p', zip, `*/${NAME}`], { maxBuffer: 2 ** 28 })

const lon = (x) => (x / HALF) * 180
const lat = (y) => Math.atan(Math.sinh((y / HALF) * Math.PI)) / RADIANS
// Where the land is cut at the edge of the world, which isn't shore.
const isCut = ([x1, y1], [x2, y2]) => (Math.abs(x1) > HALF - 10 && Math.abs(x2) > HALF - 10) || (y1 < 10 - HALF && y2 < 10 - HALF)

// https://www.esri.com/content/dam/esrisites/sitecore-archive/Files/Pdfs/library/whitepapers/pdfs/shapefile.pdf: polygons only,
// whose land is always to the right of the way round.
const rings = []
for (let at = 100; at < shp.length;) {
  const next = at + 8 + shp.readInt32BE(at + 4) * 2
  if (shp.readInt32LE(at + 8) === 5) {
    const [parts, points] = [shp.readInt32LE(at + 44), shp.readInt32LE(at + 48)]
    const starts = Array.from({ length: parts }, (_, i) => shp.readInt32LE(at + 52 + i * 4)).concat(points)
    const from = at + 52 + parts * 4
    for (let i = 0; i < parts; i++) rings.push(Array.from({ length: starts[i + 1] - starts[i] }, (_, j) => [shp.readDoubleLE(from + (starts[i] + j) * 16), shp.readDoubleLE(from + (starts[i] + j) * 16 + 8)]))
  }
  at = next
}

const kmOf = ([x1, y1], [x2, y2]) => (Math.hypot(x2 - x1, y2 - y1) / HALF) * 180 * KM * Math.cos(lat((y1 + y2) / 2) * RADIANS)
const lines = []
// The pieces of each ring, first and past the last.
const runs = []
// For each piece its middle and the way inland from there, in 128ths of a turn, counterclockwise from east, and 128 more on a small
// island.
const middles = []
for (const ring of rings) {
  const firstOfRing = lines.length
  let piece = [ring[0]]
  let km = 0
  const whole = ring.reduce((sum, point, i) => (i ? sum + kmOf(ring[i - 1], point) : 0), 0)
  if (whole < LEAST_KM) continue
  const most = whole / Math.max(1, Math.round(whole / PIECE_KM))
  const end = () => {
    if (piece.length > 1) {
      let left = km / 2
      let i = 1
      while (i < piece.length - 1 && left > kmOf(piece[i - 1], piece[i])) left -= kmOf(piece[i - 1], piece[i++])
      const [a, b] = [piece[i - 1], piece[i]]
      const share = Math.min(1, left / (kmOf(a, b) || 1))
      const [first, last] = [piece[0], piece.at(-1)]
      // Across the piece as a whole, or for an island in one piece, across its middle.
      const [dx, dy] = Math.hypot(last[0] - first[0], last[1] - first[1]) > 1 ? [last[0] - first[0], last[1] - first[1]] : [b[0] - a[0], b[1] - a[1]]
      middles.push([lon(a[0] + (b[0] - a[0]) * share), lat(a[1] + (b[1] - a[1]) * share), (Math.round((Math.atan2(-dx, dy) / Math.PI / 2) * 128 + 128) % 128) + (whole < SMALL_KM ? 128 : 0)])
      lines.push({ type: 'Feature', properties: { i: lines.length }, geometry: { type: 'LineString', coordinates: piece.map(([x, y]) => [lon(x), lat(y)]) } })
    }
    km = 0
  }
  for (let i = 1; i < ring.length; i++) {
    if (isCut(ring[i - 1], ring[i])) {
      end()
      piece = [ring[i]]
      continue
    }
    let from = ring[i - 1]
    let step = kmOf(from, ring[i])
    // A long straight stretch is cut too.
    while (km + step > most * 1.001) {
      const share = (most - km) / step
      const cut = [from[0] + (ring[i][0] - from[0]) * share, from[1] + (ring[i][1] - from[1]) * share]
      piece.push(cut)
      km = most
      end()
      piece = [cut]
      from = cut
      step = kmOf(from, ring[i])
    }
    piece.push(ring[i])
    km += step
  }
  end()
  if (lines.length > firstOfRing) runs.push([firstOfRing, lines.length])
}

const joined = (count) =>
  runs.flatMap(([first, end]) =>
    Array.from({ length: Math.ceil((end - first) / count) }, (_, i) => {
      const some = lines.slice(first + i * count, Math.min(end, first + (i + 1) * count))
      // Not over a gap at the edge of the world.
      const parts = []
      for (const { geometry } of some) {
        const [x, y] = geometry.coordinates[0]
        const last = parts.at(-1)?.at(-1)
        if (last && last[0] === x && last[1] === y) parts.at(-1).push(...geometry.coordinates.slice(1))
        else parts.push([...geometry.coordinates])
      }
      return { type: 'Feature', properties: { i: some[0].properties.i }, geometry: { type: 'MultiLineString', coordinates: parts } }
    })
  )
const tiles = []
const sizes = []
for (let z = 0; z <= MAX_ZOOM; z++) {
  const features = TOGETHER[z] ? joined(TOGETHER[z]) : lines
  // It simplifies nothing at its own last zoom, so that's past the ones made here.
  const cutter = new GeoJSONVT({ type: 'FeatureCollection', features }, { maxZoom: MAX_ZOOM + 2, indexMaxZoom: 0, indexMaxPoints: 0, tolerance: z === MAX_ZOOM ? LAST_TOLERANCE : TOLERANCE, extent: EXTENT, buffer: BUFFER })
  sizes[z] = 0
  for (let y = 0; y < 2 ** z; y++) {
    for (let x = 0; x < 2 ** z; x++) {
      const tile = cutter.getTile(z, x, y)
      if (!tile?.features.length) continue
      const data = gzipSync(fromGeojsonVt({ shore: tile }, { version: 2, extent: EXTENT }), { level: 9 })
      sizes[z] += data.length / 1e6
      tiles.push({ id: tileId(z, x, y), data })
    }
  }
}
const file = pmtiles(tiles, MAX_ZOOM, { name: 'The shore', attribution: '© OpenStreetMap contributors, ODbL', vector_layers: [{ id: 'shore', fields: { i: 'Number' } }] })
writeFileSync(join(ROOT, 'assets/shore.db'), file)

const bytes = []
let [x, y] = [0, 0]
for (const [east, north, inland] of middles) {
  const [toX, toY] = [Math.round(east * GRID), Math.round(north * GRID)]
  varint(bytes, zigzag(toX - x))
  varint(bytes, zigzag(toY - y))
  bytes.push(inland)
  ;[x, y] = [toX, toY]
}
const text = JSON.stringify({ credit: '© OpenStreetMap contributors, ODbL', count: middles.length, grid: GRID, middles: Buffer.from(bytes).toString('base64') })
writeFileSync(join(ROOT, 'public/shore.json'), text)
console.log(`shore.db ${(file.length / 1e6).toFixed(1)} MB, ${tiles.length} tiles; shore.json ${(text.length / 1e6).toFixed(2)} MB, ${middles.length} pieces from ${rings.length} rings; by zoom ${sizes.map((size) => size.toFixed(2)).join(' ')}`)
