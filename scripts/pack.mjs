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

import { changesOf } from './changes.mjs'
import { landAreas, seaside } from './land.mjs'
import { pmtiles, tileId, varint, zigzag } from './pmtiles.mjs'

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
const STRETCH = 8
const isSeam = ([x1, y1], [x2, y2]) => (Math.abs(x1) > 180 - SEAM && Math.abs(x2) > 180 - SEAM) || (Math.abs(y1) > 85 && Math.abs(y2) > 85)
function usersOf({ arcs, objects }) {
  const users = arcs.map(() => [])
  for (const { arcs: own, properties } of objects.borders.geometries) for (const arc of new Set((own ?? []).flat(2).map((arc) => (arc < 0 ? ~arc : arc)))) users[arc].push(properties)
  return users
}
const meetingsOf = (users) => users.map((list) => list.some((a, i) => list.some((b, j) => j > i && a.s < b.e && b.s < a.e)))
const isByTheSea = await seaside()
const weighedStates = presimplify(statesTopo)
const [users, usersInStates] = [usersOf(topo), usersOf(statesTopo)]
const [meet, meetStates] = [meetingsOf(users), meetingsOf(usersInStates)]
// Every border as the map draws it, once, where both neighbors' outlines have it, with the years it's anyone's: half the points for
// a phone to draw each frame. Without the outlines' own rough coasts, which lie under the water or beside the map's own.
function bordersOf({ arcs }, users, meet, weight) {
  const byYears = new Map()
  arcs.forEach((arc, which) => {
    const parts = []
    let part = null
    for (let at = 1; at < arc.length; at++) {
      const from = at - 1 - ((at - 1) % STRETCH)
      const middle = arc[Math.min(from + (STRETCH >> 1), arc.length - 1)]
      if (isSeam(arc[at - 1], arc[at]) || (!meet[which] && isByTheSea(middle))) {
        // The point it stops at stays.
        if (part && part.at(-1) !== arc[at - 1]) part.push(arc[at - 1])
        part = null
        continue
      }
      if (!part) parts.push((part = [arc[at - 1]]))
      if (at === arc.length - 1 || arc[at][2] >= weight) part.push(arc[at])
    }
    const lines = parts.filter((points) => points.length > 1).map((points) => points.map(([x, y]) => [x, y]))
    if (lines.length === 0) return
    const spans = []
    for (const { s, e } of [...users[which]].sort((a, b) => a.s - b.s)) {
      if (spans.length && s <= spans.at(-1)[1]) spans.at(-1)[1] = Math.max(spans.at(-1)[1], e)
      else spans.push([s, e])
    }
    for (const [s, e] of spans) byYears.set(`${s} ${e}`, [...(byYears.get(`${s} ${e}`) ?? []), ...lines])
  })
  return { type: 'FeatureCollection', features: [...byYears].map(([years, coordinates]) => ({ type: 'Feature', properties: { s: Number(years.split(' ')[0]), e: Number(years.split(' ')[1]) }, geometry: { type: 'MultiLineString', coordinates } })) }
}
const cutter = (data, z) => new GeoJSONVT(data, { maxZoom: z, indexMaxZoom: 0, tolerance: 0, extent: EXTENT, buffer: BUFFER })
const tiles = WEIGHTS.flatMap((weight, z) => {
  const { features } = feature(simplify(weighed, weight), topo.objects.borders)
  const shapes = { type: 'FeatureCollection', features: features.flatMap(({ geometry, properties: { s, e, c } }, i) => (geometry ? [{ type: 'Feature', properties: { i, s, e, c }, geometry }] : [])) }
  const cutters = { outlines: cutter(shapes, z), borders: cutter(bordersOf(weighed, users, meet, weight), z), names: cutter(label, z), paper: cutter(world, z), ...(z === MAX_ZOOM ? { states: cutter(stateShapes, z), state_borders: cutter(bordersOf(weighedStates, usersInStates, meetStates, 0), z), state_names: cutter(stateLabel, z) } : {}) }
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
const file = pmtiles(tiles, MAX_ZOOM, {
  name: 'Shifting Borders',
  vector_layers: [
    { id: 'outlines', fields: { ...fields, c: 'Number' } },
    { id: 'borders', fields: { s: 'Number', e: 'Number' } },
    { id: 'names', fields: { ...fields, n: 'String', a: 'Number' } },
    { id: 'paper', fields: {} },
    { id: 'states', fields },
    { id: 'state_borders', fields: { s: 'Number', e: 'Number' } },
    { id: 'state_names', fields: { ...fields, n: 'String', a: 'Number' } }
  ]
})
mkdirSync(join(ROOT, 'assets'), { recursive: true })
writeFileSync(join(ROOT, 'assets/borders.db'), file)
console.log(`borders.db ${(file.length / 1e6).toFixed(1)} MB, ${tiles.length} tiles, by zoom ${WEIGHTS.map((_, z) => `${z}: ${(tiles.filter((tile) => tile.z === z).reduce((sum, { data }) => sum + data.length, 0) / 1e6).toFixed(2)}`).join(', ')}`)

// Every shared border once, in stretches numbered as src/shoreline.ts numbers them, for the white line of a place that's picked, in
// a file of its own as it's only read then. Without the ones no two places ever had at once near a sea, which are the outlines'
// own rough coasts. A stretch's ends stay at every zoom, and none is along the edge of the world.
const LINE_EXTENTS = [1024, 1024, 1024, 4096]
function stretchesOf({ arcs }, meet, weight) {
  const features = []
  let i = 0
  arcs.forEach((arc, which) => {
    for (let from = 0; from === 0 || from < arc.length - 1; from += STRETCH, i++) {
      const points = arc.slice(from, from + STRETCH + 1)
      if (!meet[which] && isByTheSea(points[points.length >> 1])) continue
      const parts = [[]]
      points.forEach((point, at) => {
        if (at && isSeam(points[at - 1], point)) parts.push([])
        if (at === 0 || at === points.length - 1 || point[2] >= weight) parts.at(-1).push([point[0], point[1]])
      })
      const coordinates = parts.filter((part) => part.length > 1)
      if (coordinates.length) features.push({ type: 'Feature', properties: { i }, geometry: { type: 'MultiLineString', coordinates } })
    }
  })
  return { type: 'FeatureCollection', features }
}
const lineSizes = []
const lineTiles = WEIGHTS.flatMap((weight, z) => {
  const extent = LINE_EXTENTS[z]
  const cut = (data) => new GeoJSONVT(data, { maxZoom: z, indexMaxZoom: 0, tolerance: 0, extent, buffer: (BUFFER * extent) / EXTENT })
  const cutters = { lines: cut(stretchesOf(weighed, meet, weight)), ...(z === MAX_ZOOM ? { state_lines: cut(stretchesOf(weighedStates, meetStates, 0)) } : {}) }
  const found = Array.from({ length: 4 ** z }, (_, at) => [at % 2 ** z, Math.floor(at / 2 ** z)]).flatMap(([x, y]) => {
    const layers = Object.fromEntries(Object.entries(cutters).flatMap(([name, one]) => [[name, one.getTile(z, x, y)]].filter(([, tile]) => tile?.features.length)))
    return Object.keys(layers).length ? [{ id: tileId(z, x, y), data: gzipSync(fromGeojsonVt(layers, { version: 2, extent }), { level: 9 }) }] : []
  })
  lineSizes.push((found.reduce((sum, { data }) => sum + data.length, 0) / 1e6).toFixed(2))
  return found
})
const lineFile = pmtiles(lineTiles, MAX_ZOOM, { name: 'Shifting Borders, line by line', vector_layers: ['lines', 'state_lines'].map((id) => ({ id, fields: { i: 'Number' } })) })
writeFileSync(join(ROOT, 'assets/lines.db'), lineFile)
console.log(`lines.db ${(lineFile.length / 1e6).toFixed(1)} MB, by zoom ${lineSizes.join(' ')}`)

// The outlines for a tap (src/tapped.ts): every shared border once, as its number of points and each one's step from the last, then
// each territory's borders by number, as how many and each one's step from the last. All varints, a step zigzagged. Which way
// round a border runs doesn't matter to whether a spot is inside.
const { flags, images, credits } = read('flags.json')
const reasons = read('reasons.json')
// Each outline's own reasons, as places in the list of them: `w` why it began and `v` why it ended. One that had others cut out of it
// is several (overlaps.mjs), of which only the first began as OpenHistoricalMap says, and only the last ended so.
function whysOf(territories) {
  const list = []
  const numbers = new Map()
  const numberOf = (text) => numbers.get(text) ?? (numbers.set(text, list.length), list.push(text) - 1)
  const ends = new Map()
  for (const { o, s, e } of territories) if (o !== undefined) ends.set(o, [Math.min(s, ends.get(o)?.[0] ?? s), Math.max(e, ends.get(o)?.[1] ?? e)])
  const whys = territories.map(({ o, s, e }) => {
    const [start, end] = reasons[o] ?? []
    return { ...(start && s === ends.get(o)[0] ? { w: numberOf(plain(start)) } : {}), ...(end && e === ends.get(o)[1] ? { v: numberOf(plain(end)) } : {}) }
  })
  return { list, whys }
}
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
  const { features } = feature(topo, topo.objects.borders)
  const areas = await landAreas(features)
  const list = [...new Set(items.filter(Boolean))]
  const listed = territories.map(({ o, q, a, c, ...rest }, i) => ({ ...rest, ...(areas[i] ? { km: areas[i] } : {}), ...(items[i] ? { f: list.indexOf(items[i]) } : {}) }))
  const changes = await changesOf(listed, features)
  const { list: whyList, whys } = whysOf(territories)
  const text = plain(
    JSON.stringify({
      territories: listed.map((one, i) => ({ ...one, ...(changes.has(i) ? { c: changes.get(i) } : {}), ...whys[i] })),
      reasons: whyList,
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
