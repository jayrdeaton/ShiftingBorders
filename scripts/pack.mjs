// Makes what the app loads from data/borders.json and data/facts.json (npm run data:pack):
// - assets/borders.db: the outlines and names as one file of vector tiles (PMTiles), which MapLibre reads by itself and filters
//   by year. The app never holds the outlines: handing the map each year's took over 2 GB on an iPhone 12, and iOS closed it.
// - public/territories.json: everything else, the names, dates, facts and sizes, and the outlines once more, packed small, to
//   tell what was tapped.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'
import { feature } from 'topojson-client'
import { presimplify, simplify } from 'topojson-simplify'

import { landAreas } from './land.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
// The outlines come from tiles of zoom 3 and 1,024 units, so there's nothing finer to keep past this. MapLibre draws it closer in.
const MAX_ZOOM = 3
const EXTENT = 4096
// Room round a tile, so an outline's line isn't seen to stop at its edge.
const BUFFER = 64
// The size of triangle (square degrees) a point must make to be kept at each zoom: under a pixel on a phone. Taken from the
// shared borders, so neighbors stay joined.
const WEIGHTS = [0.03, 0.008, 0.002, 0]

const topo = JSON.parse(readFileSync(join(ROOT, 'data/borders.json'), 'utf8'))
const { items, facts } = JSON.parse(readFileSync(join(ROOT, 'data/facts.json'), 'utf8'))
const territories = topo.objects.borders.geometries.map(({ properties }) => properties)
// What scripts/build-borders.mjs calls an outline with no name, which the map leaves unlabeled.
const NO_NAME = 'Unnamed'
// Names and facts with a plain hyphen for every longer dash.
const plain = (text) => text.replace(/[\u2013\u2014]/g, '-')
for (const one of territories) one.n = plain(one.n)

function varint(out, value) {
  while (value > 127) {
    out.push((value % 128) | 128)
    value = Math.floor(value / 128)
  }
  out.push(value)
}

// PMTiles' order: along a Hilbert curve, a zoom after another.
function tileId(z, x, y) {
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
function pmtiles(tiles, metadata) {
  tiles.sort((a, b) => a.id - b.id)
  const directory = []
  varint(directory, tiles.length)
  tiles.forEach(({ id }, i) => varint(directory, id - (tiles[i - 1]?.id ?? 0)))
  tiles.forEach(() => varint(directory, 1))
  tiles.forEach(({ data }) => varint(directory, data.length))
  tiles.forEach((_, i) => varint(directory, i === 0 ? 1 : 0))
  const root = gzipSync(Buffer.from(directory))
  const about = gzipSync(JSON.stringify(metadata))
  const header = Buffer.alloc(127)
  header.write('PMTiles', 0)
  header[7] = 3
  const data = Buffer.concat(tiles.map((tile) => tile.data))
  const [rootAt, aboutAt] = [127, 127 + root.length]
  const dataAt = aboutAt + about.length
  ;[rootAt, root.length, aboutAt, about.length, dataAt, 0, dataAt, data.length, tiles.length, tiles.length, tiles.length].forEach((value, i) => header.writeBigUInt64LE(BigInt(value), 8 + i * 8))
  header.set([1, 2, 2, 1, 0, MAX_ZOOM], 96)
  ;[-180, -85, 180, 85].forEach((value, i) => header.writeInt32LE(value * 1e7, 102 + i * 4))
  return Buffer.concat([header, root, about, data])
}

const weighed = presimplify(topo)
const label = { type: 'FeatureCollection', features: territories.flatMap(({ n, s, e, a, at }, i) => (n === NO_NAME ? [] : [{ type: 'Feature', properties: { i, n, s, e, a }, geometry: { type: 'Point', coordinates: at } }])) }
// The whole world, which src/BorderMap.tsx lays over an old map as paper. To the poles, or the globe has a hole at each.
const world = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]]] } }] } // prettier-ignore
const cutter = (data, z) => new GeoJSONVT(data, { maxZoom: z, indexMaxZoom: 0, tolerance: 0, extent: EXTENT, buffer: BUFFER })
const tiles = WEIGHTS.flatMap((weight, z) => {
  const { features } = feature(simplify(weighed, weight), topo.objects.borders)
  const shapes = { type: 'FeatureCollection', features: features.flatMap(({ geometry, properties: { s, e, c } }, i) => (geometry ? [{ type: 'Feature', properties: { i, s, e, c }, geometry }] : [])) }
  const [outlines, names, paper] = [cutter(shapes, z), cutter(label, z), cutter(world, z)]
  return Array.from({ length: 4 ** z }, (_, at) => [at % 2 ** z, Math.floor(at / 2 ** z)]).flatMap(([x, y]) => {
    const layers = Object.fromEntries(Object.entries({ outlines: outlines.getTile(z, x, y), names: names.getTile(z, x, y), paper: paper.getTile(z, x, y) }).filter(([, tile]) => tile?.features.length))
    return Object.keys(layers).length ? [{ id: tileId(z, x, y), data: gzipSync(fromGeojsonVt(layers, { version: 2, extent: EXTENT }), { level: 9 }), z }] : []
  })
})
const fields = { i: 'Number', s: 'Number', e: 'Number' }
const file = pmtiles(tiles, {
  name: 'Shifting Borders',
  vector_layers: [
    { id: 'outlines', fields: { ...fields, c: 'Number' } },
    { id: 'names', fields: { ...fields, n: 'String', a: 'Number' } },
    { id: 'paper', fields: {} }
  ]
})
mkdirSync(join(ROOT, 'assets'), { recursive: true })
writeFileSync(join(ROOT, 'assets/borders.db'), file)
console.log(`borders.db ${(file.length / 1e6).toFixed(1)} MB, ${tiles.length} tiles, by zoom ${WEIGHTS.map((_, z) => `${z}: ${(tiles.filter((tile) => tile.z === z).reduce((sum, { data }) => sum + data.length, 0) / 1e6).toFixed(2)}`).join(', ')}`)

// The outlines for a tap (src/tapped.ts): every shared border once, as its number of points and each one's step from the last, then
// each territory's borders by number, as how many and each one's step from the last. All varints, a step zigzagged. Which way
// round a border runs doesn't matter to whether a spot is inside.
const zigzag = (value) => (value < 0 ? -value * 2 - 1 : value * 2)
const lines = []
for (const arc of topo.arcs) {
  varint(lines, arc.length)
  for (const [x, y] of arc) {
    varint(lines, zigzag(x))
    varint(lines, zigzag(y))
  }
}
const rings = []
for (const { arcs } of topo.objects.borders.geometries) {
  const list = arcs ? arcs.flat(2).map((arc) => (arc < 0 ? ~arc : arc)) : []
  varint(rings, list.length)
  list.forEach((arc, i) => varint(rings, zigzag(arc - (list[i - 1] ?? 0))))
}
const areas = await landAreas(feature(topo, topo.objects.borders).features)
const list = [...new Set(items.filter(Boolean))]
const text = plain(
  JSON.stringify({
    territories: territories.map(({ o, q, a, c, ...rest }, i) => ({ ...rest, ...(areas[i] ? { km: areas[i] } : {}), ...(items[i] ? { f: list.indexOf(items[i]) } : {}) })),
    facts: list.map((id) => facts[id]),
    lines: Buffer.from(lines).toString('base64'),
    rings: Buffer.from(rings).toString('base64'),
    count: topo.arcs.length,
    transform: topo.transform
  })
)
writeFileSync(join(ROOT, 'public/territories.json'), text)
console.log(`territories.json ${(text.length / 1e6).toFixed(1)} MB, ${(gzipSync(text).length / 1e6).toFixed(1)} MB gzipped`)
