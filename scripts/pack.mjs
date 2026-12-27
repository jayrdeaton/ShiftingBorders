// Makes what the app loads from data/borders.json and data/facts.json, and data/states.json and data/state-facts.json (npm run
// data:pack):
// - assets/borders.db: the outlines and names as one file of vector tiles (PMTiles), which MapLibre reads by itself and filters
//   by year. The app never holds the outlines: handing the map each year's took over 2 GB on an iPhone 12, and iOS closed it.
// - public/territories.json: everything else, the names, dates, facts and sizes, and the outlines once more, packed small, to
//   tell what was tapped.
// - public/states.json: the same for the states inside the countries, in a file of its own as it's read only once one is wanted.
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

const read = (name) => JSON.parse(readFileSync(join(ROOT, 'data', name), 'utf8'))
const propertiesOf = (topo) => topo.objects.borders.geometries.map(({ properties }) => properties)
const topo = read('borders.json')
const territories = propertiesOf(topo)
const statesTopo = read('states.json')
const states = propertiesOf(statesTopo)
// What scripts/build-borders.mjs calls an outline with no name, which the map leaves unlabeled.
const NO_NAME = 'Unnamed'
// Names and facts with a plain hyphen for every longer dash.
const plain = (text) => text.replace(/[\u2013\u2014]/g, '-')
for (const one of [...territories, ...states]) one.n = plain(one.n)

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
const labelsOf = (list) => ({ type: 'FeatureCollection', features: list.flatMap(({ n, s, e, a, at }, i) => (n === NO_NAME ? [] : [{ type: 'Feature', properties: { i, n, s, e, a }, geometry: { type: 'Point', coordinates: at } }])) })
const label = labelsOf(territories)
// The states are only drawn close in, so only the last zoom has them.
const stateLabel = labelsOf(states)
const stateShapes = { type: 'FeatureCollection', features: feature(statesTopo, statesTopo.objects.borders).features.flatMap(({ geometry, properties: { s, e } }, i) => (geometry ? [{ type: 'Feature', properties: { i, s, e }, geometry }] : [])) }
// The whole world, which src/BorderMap.tsx lays over an old map as paper. To the poles, or the globe has a hole at each.
const world = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]]] } }] } // prettier-ignore
// An outline over the 180th meridian is cut in two there, and the cut would be drawn as a border through Russia's far east and
// Fiji. So where it runs along the edge of the world it's moved out past the tile, where nothing is drawn. Within this many
// degrees, as some sources stop a little short.
const SEAM = 0.1
function hideSeam(ring, z, x) {
  const near = (SEAM / 360) * EXTENT * 2 ** z
  const outside = ([at]) => (x === 0 && Math.abs(at) <= near ? -BUFFER : x === 2 ** z - 1 && Math.abs(at - EXTENT) <= near ? EXTENT + BUFFER : null)
  const moved = []
  ring.forEach((point, i) => {
    const out = outside(point)
    const along = (other) => out !== null && other !== undefined && other[1] !== point[1] && outside(other) === out
    const [before, after] = [along(ring[i - 1]), along(ring[i + 1])]
    // The run's own ends stay, and what's between them goes.
    if (before) moved.push([out, point[1]])
    if (!before || !after) moved.push(point)
    if (after && !before) moved.push([out, point[1]])
  })
  return moved
}
const cutter = (data, z) => new GeoJSONVT(data, { maxZoom: z, indexMaxZoom: 0, tolerance: 0, extent: EXTENT, buffer: BUFFER })
const tiles = WEIGHTS.flatMap((weight, z) => {
  const { features } = feature(simplify(weighed, weight), topo.objects.borders)
  const shapes = { type: 'FeatureCollection', features: features.flatMap(({ geometry, properties: { s, e, c } }, i) => (geometry ? [{ type: 'Feature', properties: { i, s, e, c }, geometry }] : [])) }
  const cutters = { outlines: cutter(shapes, z), names: cutter(label, z), paper: cutter(world, z), ...(z === MAX_ZOOM ? { states: cutter(stateShapes, z), state_names: cutter(stateLabel, z) } : {}) }
  return Array.from({ length: 4 ** z }, (_, at) => [at % 2 ** z, Math.floor(at / 2 ** z)]).flatMap(([x, y]) => {
    const layers = Object.fromEntries(
      Object.entries(cutters).flatMap(([name, one]) => {
        const tile = one.getTile(z, x, y)
        if (tile && (name === 'outlines' || name === 'states')) tile.features = tile.features.map((one) => ({ ...one, geometry: one.geometry.map((ring) => hideSeam(ring, z, x)) }))
        return tile?.features.length ? [[name, tile]] : []
      })
    )
    return Object.keys(layers).length ? [{ id: tileId(z, x, y), data: gzipSync(fromGeojsonVt(layers, { version: 2, extent: EXTENT }), { level: 9 }), z }] : []
  })
})
const fields = { i: 'Number', s: 'Number', e: 'Number' }
const file = pmtiles(tiles, {
  name: 'Shifting Borders',
  vector_layers: [
    { id: 'outlines', fields: { ...fields, c: 'Number' } },
    { id: 'names', fields: { ...fields, n: 'String', a: 'Number' } },
    { id: 'paper', fields: {} },
    { id: 'states', fields },
    { id: 'state_names', fields: { ...fields, n: 'String', a: 'Number' } }
  ]
})
mkdirSync(join(ROOT, 'assets'), { recursive: true })
writeFileSync(join(ROOT, 'assets/borders.db'), file)
console.log(`borders.db ${(file.length / 1e6).toFixed(1)} MB, ${tiles.length} tiles, by zoom ${WEIGHTS.map((_, z) => `${z}: ${(tiles.filter((tile) => tile.z === z).reduce((sum, { data }) => sum + data.length, 0) / 1e6).toFixed(2)}`).join(', ')}`)

// The outlines for a tap (src/tapped.ts): every shared border once, as its number of points and each one's step from the last, then
// each territory's borders by number, as how many and each one's step from the last. All varints, a step zigzagged. Which way
// round a border runs doesn't matter to whether a spot is inside.
const zigzag = (value) => (value < 0 ? -value * 2 - 1 : value * 2)
const { flags, images, credits } = read('flags.json')
async function writeFile(name, topo, territories, { items, facts }) {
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
      facts: list.map((id) => ({ ...facts[id], ...(flags[id] ? { flags: flags[id] } : {}) })),
      lines: Buffer.from(lines).toString('base64'),
      rings: Buffer.from(rings).toString('base64'),
      count: topo.arcs.length,
      transform: topo.transform
    })
  )
  writeFileSync(join(ROOT, 'public', name), text)
  console.log(`${name} ${(text.length / 1e6).toFixed(1)} MB, ${(gzipSync(text).length / 1e6).toFixed(1)} MB gzipped`)
}
await writeFile('territories.json', topo, territories, read('facts.json'))
await writeFile('states.json', statesTopo, states, read('state-facts.json'))

// How many times as wide as it's high a WebP is: https://developers.google.com/speed/webp/docs/riff_container
function ratioOf(webp) {
  const kind = webp.toString('latin1', 12, 16)
  if (kind === 'VP8X') return (webp.readUIntLE(24, 3) + 1) / (webp.readUIntLE(27, 3) + 1)
  if (kind === 'VP8L') return ((webp.readUInt32LE(21) & 0x3fff) + 1) / (((webp.readUInt32LE(21) >> 14) & 0x3fff) + 1)
  return (webp.readUInt16LE(26) & 0x3fff) / (webp.readUInt16LE(28) & 0x3fff)
}
const pictures = JSON.stringify(images.map((image, i) => [Number(ratioOf(Buffer.from(image, 'base64')).toFixed(3)), image, ...(credits[i] ? [credits[i]] : [])]))
writeFileSync(join(ROOT, 'public/flags.json'), pictures)
console.log(`flags.json ${(pictures.length / 1e6).toFixed(1)} MB, ${images.length} flags`)

// The same credits as a page, which CREDITS.md links to.
const pageOf = (file) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_')).replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`
const escaped = (text) => plain(text).replace(/[\\`*_[\]<>|]/g, '\\$&')
const rows = credits
  .filter(Boolean)
  .sort((a, b) => a[3].localeCompare(b[3], 'en'))
  .map(([by, license, url, file]) => `- [${escaped(file.replace(/\.\w+$/, ''))}](${pageOf(file)}) by ${escaped(by)}, ${url ? `[${license}](${url})` : license}`)
writeFileSync(join(ROOT, 'docs/flags.md'), `# Flags that need a credit\n\nFrom Wikimedia Commons, made smaller. Written by \`npm run data:pack\`. The other flags are in the public domain, CC0 or free for any use.\n\n${rows.join('\n')}\n`)
