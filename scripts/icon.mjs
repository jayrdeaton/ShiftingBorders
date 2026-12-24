// The app's icon, every version of it: Austria-Hungary in 1914 as one empire on old-map paper left of the slider, and the same
// outline as today's countries on the app's own map right of it (Jay, 2026-12-23: "Yes, finish it"). In the style of How Big?'s
// and AtlasTastic's: shaded terrain and sea floor, a solid shape, a deeper outline, a soft shadow. Writes assets/images and a
// preview, icon-ideas/final-sheet.png. Borrows resvg from HexFleet, sharp from Pixelated, and the outlines and sea floor from
// How Big?. Relief: Natural Earth's (public domain), OpenFreeMap's tiles at zoom 5, kept in icon-ideas/tiles.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { feature } from 'topojson-client'

const { Resvg } = createRequire('/Users/jay/Developer/HexFleet/package.json')('@resvg/resvg-js')
const sharp = createRequire('/Users/jay/Developer/Pixelated/package.json')('sharp')
const howBig = createRequire('/Users/jay/Developer/HowBig/package.json')
const { PMTiles } = howBig('pmtiles')

const topo = JSON.parse(readFileSync('public/borders.json'))
const borders = feature(topo, topo.objects.borders).features.filter((f) => f.geometry)
const land = JSON.parse(readFileSync('/Users/jay/Developer/HowBig/src/data/countries-10m.json')).features
const at = (year) => borders.filter(({ properties: p }) => p.s <= year + 0.5 && p.e > year + 0.5).sort((a, b) => b.properties.a - a.properties.a)

const S = 1024
const R = Math.PI / 180
// The map reaches past the icon's edge, for Android's background.
const FROM = -256
const WIDE = 1536
const EDGE = 300

// Pictures: the tiles they need at one zoom, joined, then read through the projection a pixel at a time.
const Z = 5
const T = 512
const X = [15, 20]
const Y = [8, 13]
const W = (X[1] - X[0] + 1) * T
const H = (Y[1] - Y[0] + 1) * T
async function mosaic(tile, background) {
  const jobs = []
  for (let x = X[0]; x <= X[1]; x++) for (let y = Y[0]; y <= Y[1]; y++) jobs.push(tile(x, y).then(async (data) => data && { input: await sharp(data).resize(T, T).png().toBuffer(), left: (x - X[0]) * T, top: (y - Y[0]) * T }))
  const layers = (await Promise.all(jobs)).filter(Boolean)
  return sharp({ create: { width: W, height: H, channels: 3, background } })
    .composite(layers)
    .removeAlpha()
    .raw()
    .toBuffer()
}
mkdirSync('icon-ideas/tiles', { recursive: true })
async function reliefTile(x, y) {
  const file = `icon-ideas/tiles/${Z}-${x}-${y}.png`
  if (!existsSync(file)) {
    const response = await fetch(`https://tiles.openfreemap.org/natural_earth/ne2sr/${Z}/${x}/${y}.png`)
    if (!response.ok) throw new Error(`${response.status} for relief ${x},${y}`)
    writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  }
  return readFileSync(file)
}
const seaFile = readFileSync('/Users/jay/Developer/HowBig/node_modules/@tastic/map/assets/sea-floor.db')
const sea = new PMTiles({ getKey: () => 'sea', getBytes: async (from, length) => ({ data: seaFile.buffer.slice(seaFile.byteOffset + from, seaFile.byteOffset + from + length) }) })
const { maxZoom } = await sea.getHeader()
async function seaTile(x, y) {
  const up = Math.max(0, Z - maxZoom)
  const n = 2 ** up
  const found = await sea.getZxy(Z - up, x >> up, y >> up)
  if (!found) return null
  const whole = sharp(Buffer.from(found.data))
  const { width } = await whole.metadata()
  const part = width / n
  return whole
    .extract({ left: (x % n) * part, top: (y % n) * part, width: part, height: part })
    .png()
    .toBuffer()
}
const [reliefTiles, seaTiles] = await Promise.all([mosaic(reliefTile, '#fff'), mosaic(seaTile, '#5996bb')])

function view([lon0, lat0], scale) {
  const s0 = Math.sin(lat0 * R)
  const c0 = Math.cos(lat0 * R)
  const project = ([lon, lat]) => {
    const l = (lon - lon0) * R
    const s = Math.sin(lat * R)
    const c = Math.cos(lat * R)
    const k = Math.sqrt(2 / Math.max(0.02, 1 + s0 * s + c0 * c * Math.cos(l)))
    return [512 + scale * k * c * Math.sin(l), 512 - scale * k * (c0 * s - s0 * c * Math.cos(l))]
  }
  const picture = async (tiles, recolor) => {
    const out = Buffer.alloc(WIDE * WIDE * 3)
    for (let v = 0; v < WIDE; v++) {
      for (let u = 0; u < WIDE; u++) {
        const x = (u + FROM + 0.5 - 512) / scale
        const y = (512 - v - FROM - 0.5) / scale
        const r = Math.hypot(x, y) || 1e-9
        const c = 2 * Math.asin(r / 2)
        const s = Math.cos(c) * s0 + (y * Math.sin(c) * c0) / r
        const lon = lon0 + Math.atan2(x * Math.sin(c), r * c0 * Math.cos(c) - y * s0 * Math.sin(c)) / R
        const px = Math.max(0, Math.min(W - 2, ((lon + 180) / 360) * 2 ** Z * T - X[0] * T - 0.5))
        const py = Math.max(0, Math.min(H - 2, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** Z * T - Y[0] * T - 0.5))
        const ix = Math.floor(px)
        const iy = Math.floor(py)
        const [a, b] = [px - ix, py - iy]
        const read = (i, j, k) => tiles[(j * W + i) * 3 + k]
        const rgb = [0, 1, 2].map((k) => (read(ix, iy, k) * (1 - a) + read(ix + 1, iy, k) * a) * (1 - b) + (read(ix, iy + 1, k) * (1 - a) + read(ix + 1, iy + 1, k) * a) * b)
        recolor(rgb).forEach((q, k) => (out[(v * WIDE + u) * 3 + k] = Math.max(0, Math.min(255, Math.round(q)))))
      }
    }
    return (
      'data:image/png;base64,' +
      (
        await sharp(out, { raw: { width: WIDE, height: WIDE, channels: 3 } })
          .png()
          .toBuffer()
      ).toString('base64')
    )
  }
  return { project, picture }
}

const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) / 2)
const SIDES = [
  [0, -EDGE, 1],
  [0, S + EDGE, -1],
  [1, -EDGE, 1],
  [1, S + EDGE, -1]
]
const trim = (ring) =>
  SIDES.reduce((points, [axis, edge, way]) => {
    const inside = (p) => (p[axis] - edge) * way >= 0
    return points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length]
      const t = (edge - p[axis]) / (q[axis] - p[axis])
      const cross = inside(p) !== inside(q) ? [[p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]] : []
      return inside(p) ? [p, ...cross] : cross
    })
  }, ring)
const pathOf = (geometry, project, least = 120) =>
  (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
    .flat()
    .map((ring) => trim(ring.map(project)))
    .filter((ring) => ring.length > 2 && area(ring) > least)
    .map((ring) => 'M' + ring.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z')
    .join('')

const mix = (a, b, t) => a.map((q, i) => q + (b[i] - q) * t)
const luma = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b
// Old paper: the hills' light and shade kept, their colors swapped for a brown ink on cream.
const paperLand = (rgb) => mix([120, 86, 48], [238, 219, 178], Math.min(1, Math.max(0, (luma(rgb) - 70) / 160)))
const paperSea = (rgb) => mix([190, 166, 122], [226, 207, 166], Math.min(1, Math.max(0, (luma(rgb) - 60) / 90)))
// How Big?'s relief: a little more color and contrast.
const vividLand = (rgb) => rgb.map((q) => (luma(rgb) + (q - luma(rgb)) * 1.3 - 128) * 1.12 + 128)
const same = (rgb) => rgb
const deeper = (hex, by = 0.58) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * by)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')

// Thousands of tiny bends read as fraying at this size: the shape keeps the bends over `tolerance`, its corners rounded.
function simplify(points, tolerance) {
  const keep = new Set([0, points.length - 1])
  const walk = (a, b) => {
    const [dx, dy] = [points[b][0] - points[a][0], points[b][1] - points[a][1]]
    const long = Math.hypot(dx, dy)
    let [far, at] = [tolerance, -1]
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [points[i][0] - points[a][0], points[i][1] - points[a][1]]
      const off = long ? Math.abs(px * dy - py * dx) / long : Math.hypot(px, py)
      if (off > far) [far, at] = [off, i]
    }
    if (at > 0) {
      keep.add(at)
      walk(a, at)
      walk(at, b)
    }
  }
  walk(0, points.length - 1)
  return points.filter((_, i) => keep.has(i))
}
// A hook that all but closes on itself (a peninsula, a narrow bay) swells into a lump under the thick rim: it's cut across.
function unhook(points) {
  const kept = []
  for (let i = 0; i < points.length; i++) {
    kept.push(points[i])
    let [long, to] = [0, i]
    for (let j = i + 1; j < Math.min(points.length, i + 10); j++) {
      long += Math.hypot(points[j][0] - points[j - 1][0], points[j][1] - points[j - 1][1])
      const across = Math.hypot(points[j][0] - points[i][0], points[j][1] - points[i][1])
      if (across < 20 && long > 2.5 * across && long < 160) to = j
    }
    if (to > i) i = to - 1
  }
  return kept
}
const round = (ring) =>
  ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length]
    return [mix(p, q, 0.25), mix(p, q, 0.75)]
  })
const smoothOf = (geometry, project, least, tolerance = 5) =>
  (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
    .map((rings) => rings[0].map(project))
    .filter((ring) => area(ring) > least)
    .map((ring) => round(round(unhook(simplify(ring, tolerance)))))
    .map((ring) => 'M' + ring.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z')
    .join('')

const SPLIT = 512
const KNOB = 856
const { project, picture } = view([17.9, 46.7], 4000)
const coast = land.map((f) => pathOf(f.geometry, project)).join('')
const empire = at(1914).find((f) => f.properties.n === 'Austria-Hungary')
const shape = smoothOf(empire.geometry, project, 20000)
const NAMES = ['Austria', 'Hungary', 'Slovakia', 'Czech', 'Poland', 'Ukraine', 'Romania', 'Serbia', 'Croatia', 'Bosnia', 'Slovenia', 'Italy', 'Montenegro']
const parts = NAMES.map((name) => {
  const found = at(2026).filter((f) => f.properties.n.startsWith(name))
  if (found.length !== 1) throw new Error(`${found.length} found for ${name}`)
  return smoothOf(found[0].geometry, project, 200)
})
const borderLines = (year) =>
  at(year)
    .map((f) => `<path d="${pathOf(f.geometry, project)}"/>`)
    .join('')
const [lines1914, lines2026] = [borderLines(1914), borderLines(2026)]

const RED = '#d42a3c'
const grey = (lo, hi) => (rgb) => Array(3).fill(lo + (hi - lo) * Math.min(1, Math.max(0, (luma(rgb) - 70) / 160)))
const LOOKS = {
  color: { land: [paperLand, vividLand], sea: [paperSea, same], ink: ['#5b4226', '#50585f'], empire: RED, rim: deeper(RED), gap: '#fff', knob: '#25689f', shadow: 0.5, parts: ['#33a852', '#ffd02e', '#2f86e0', '#1fb5a5', '#ff8f1f', '#8b5fd0', '#33a852', '#2f86e0', '#1fb5a5', '#ff8f1f', '#33a852', '#33a852', '#8b5fd0'] },
  // iOS tints by brightness: black stays dark, white takes the full tint.
  tinted: { land: [grey(30, 72), grey(14, 44)], sea: [() => [22, 22, 22], () => [0, 0, 0]], ink: ['#6a6a6a', '#5a5a5a'], empire: '#e4e4e4', rim: '#000', gap: '#000', knob: '#000', shadow: 0.7, parts: ['#8a8a8a', '#f0f0f0', '#8a8a8a', '#c4c4c4', '#c4c4c4', '#8a8a8a', '#b0b0b0', '#c4c4c4', '#8a8a8a', '#b0b0b0', '#8a8a8a', '#8a8a8a', '#c4c4c4'] }
}

const box = `x="${FROM}" y="${FROM}" width="${WIDE}" height="${WIDE}"`
const defs = '<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>' + `<clipPath id="coast"><path d="${coast}"/></clipPath><clipPath id="empire"><path d="${shape}"/></clipPath>` + `<clipPath id="l"><rect x="${FROM}" y="${FROM}" width="${SPLIT - FROM}" height="${WIDE}"/></clipPath><clipPath id="r"><rect x="${SPLIT}" y="${FROM}" width="${SPLIT - FROM}" height="${WIDE}"/></clipPath>`
const halves = (left, right) => `<g clip-path="url(#l)">${left}</g><g clip-path="url(#r)">${right}</g>`
const image = (uri, clip) => `<image ${box} xlink:href="${uri}"${clip ? ' clip-path="url(#coast)"' : ''}/>`

async function mapOf(look) {
  const [oldLand, newLand, oldSea, newSea] = await Promise.all([picture(reliefTiles, look.land[0]), picture(reliefTiles, look.land[1]), picture(seaTiles, look.sea[0]), picture(seaTiles, look.sea[1])])
  const ink = (lines, color) => `<g clip-path="url(#coast)" fill="none" stroke="${color}" stroke-width="4" stroke-opacity="0.6">${lines}</g>`
  return halves(image(oldSea) + image(oldLand, true) + ink(lines1914, look.ink[0]), image(newSea) + image(newLand, true) + ink(lines2026, look.ink[1]))
}
const pieces = (look, gap = 10) => parts.map((d, i) => `<path d="${d}" fill="${look.parts[i]}" stroke="${look.gap}" stroke-width="${gap}" stroke-linejoin="round"/>`).join('')
// The rim lies over the pieces' edges by a little, so none of their white lines run along it.
const placesOf = (look, gap) => {
  const rim = (width) => `<path d="${shape}" fill="none" stroke="${look.rim}" stroke-width="${width}" stroke-linejoin="round"/>`
  return `<path d="${shape}" transform="translate(10 26)" fill="#000" opacity="${look.shadow}" filter="url(#soft)"/>` + rim(40) + halves(`<path d="${shape}" fill="${look.empire}"/>`, `<g clip-path="url(#empire)">${pieces(look, gap)}</g>`) + rim(12)
}
const chevrons = (color) => `<path d="M${SPLIT - 16},${KNOB - 26}l-25,26l25,26M${SPLIT + 16},${KNOB - 26}l25,26l-25,26" fill="none" stroke="${color}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>`
const sliderOf = (look) => `<rect x="${SPLIT - 13}" y="${FROM}" width="26" height="${WIDE}" fill="#000" opacity="0.4" filter="url(#soft)"/><rect x="${SPLIT - 11}" y="${FROM}" width="22" height="${WIDE}" fill="#fff"/>` + `<circle cx="${SPLIT + 4}" cy="${KNOB + 10}" r="70" fill="#000" opacity="0.45" filter="url(#soft)"/><circle cx="${SPLIT}" cy="${KNOB}" r="68" fill="#fff"/>` + chevrons(look.knob)

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${S} ${S}">${defs}${body}</svg>`
const about = (k, body) => `<g transform="translate(512 512) scale(${k}) translate(-512 -512)">${body}</g>`
// Android shows the middle 72 of 108dp and keeps 66dp of it safe: the same drawing at 72/108, the map under the shape.
const DP = 72 / 108
const { color, tinted } = LOOKS
const [colorMap, tintedMap] = await Promise.all([mapOf(color), mapOf(tinted)])
// Android's themed icon reads the alpha alone: the empire solid, its countries cut apart, the slider in a slit between.
const monochrome = `<mask id="cut" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/><g clip-path="url(#r)" fill="none" stroke="#000" stroke-width="22" stroke-linejoin="round">${parts.map((d) => `<path d="${d}"/>`).join('')}</g><rect x="${SPLIT - 34}" y="${FROM}" width="68" height="${WIDE}" fill="#000"/><circle cx="${SPLIT}" cy="${KNOB}" r="92" fill="#000"/></mask>` + `<mask id="arrows" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/>${chevrons('#000')}</mask>` + `<g mask="url(#cut)"><path d="${shape}" fill="#fff"/><g clip-path="url(#l)"><path d="${shape}" fill="none" stroke="#fff" stroke-width="16"/></g></g><g mask="url(#arrows)"><rect x="${SPLIT - 11}" y="100" width="22" height="${KNOB - 100}" fill="#fff"/><circle cx="${SPLIT}" cy="${KNOB}" r="68" fill="#fff"/></g>`
const files = {
  'icon-light.png': [svg(colorMap + placesOf(color) + sliderOf(color)), S, true],
  'icon-tinted.png': [svg(tintedMap + placesOf(tinted) + sliderOf(tinted)), S, true],
  'android-icon-background.png': [svg(about(DP, colorMap)), S, true],
  'android-icon-foreground.png': [svg(about(DP, placesOf(color) + sliderOf(color))), S],
  'android-icon-monochrome.png': [svg(about(DP, monochrome)), S],
  // No map and no knob at a tab's size, just the shape and the split.
  'favicon.png': [svg(about(1.08, placesOf({ ...color, shadow: 0 }, 18) + `<rect x="${SPLIT - 20}" y="130" width="40" height="764" rx="20" fill="#fff"/>`)), 256]
}
const OUT = 'assets/images/'
await Promise.all(
  Object.entries(files).map(async ([name, [text, size, opaque]]) => {
    const drawn = sharp(new Resvg(text, { fitTo: { mode: 'width', value: size } }).render().asPng())
    writeFileSync(OUT + name, await (opaque ? drawn.removeAlpha() : drawn).png({ compressionLevel: 9 }).toBuffer())
  })
)
// Dark mode's is the same picture, as in How Big? and AtlasTastic. It has to be there, or iOS darkens the light one itself.
writeFileSync(OUT + 'icon-dark.png', readFileSync(OUT + 'icon-light.png'))

// How far the shape and the knob reach, against Android's safe circle.
const reach = Math.max(KNOB - 512 + 68, ...[...shape.matchAll(/([\d.-]+),([\d.-]+)/g)].map(([, x, y]) => Math.hypot(x - 512, y - 512) + 20)) * DP
console.log(`Android: reaches ${Math.round(reach)} of ${Math.round((S * 33) / 108)}`)

// The preview: light, dark and tinted as iOS shows them, Android's as a launcher masks it and its themed icon, and the favicon.
const read = (name) => readFileSync(OUT + name)
const tint = await sharp(read('icon-tinted.png'))
  .composite([{ input: { create: { width: S, height: S, channels: 3, background: '#ffb340' } }, blend: 'multiply' }])
  .png()
  .toBuffer()
const seen = (data) => sharp(data).extract({ left: 171, top: 171, width: 683, height: 683 }).png().toBuffer()
const layered = await sharp(read('android-icon-background.png'))
  .composite([{ input: read('android-icon-foreground.png') }])
  .png()
  .toBuffer()
const ink = await sharp({ create: { width: S, height: S, channels: 3, background: '#294021' } })
  .joinChannel(await sharp(read('android-icon-monochrome.png')).extractChannel(3).toBuffer())
  .png()
  .toBuffer()
const themed = await sharp({ create: { width: S, height: S, channels: 3, background: '#d9e7cb' } })
  .composite([{ input: ink }])
  .png()
  .toBuffer()
const tab = (background) =>
  sharp({ create: { width: 256, height: 256, channels: 3, background } })
    .composite([{ input: read('favicon.png') }])
    .png()
    .toBuffer()
const shown = [read('icon-light.png'), read('icon-dark.png'), tint, await seen(layered), await seen(themed), await tab('#eceff1'), await tab('#202124')]
const cell = async (data, size, left, top, r) => ({
  input: await sharp(await sharp(data).resize(size, size).toBuffer())
    .composite([{ input: Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * r}"/></svg>`), blend: 'dest-in' }])
    .png()
    .toBuffer(),
  left,
  top
})
const cells = await Promise.all(
  shown.flatMap((data, i) => {
    const r = i === 3 || i === 4 ? 0.5 : 0.225
    return [cell(data, 300, 20 + i * 320, 20, r), cell(data, 60, 20 + i * 320, 345, r), cell(data, 32, 100 + i * 320, 359, r)]
  })
)
await sharp({ create: { width: 2260, height: 430, channels: 3, background: '#e9e6df' } })
  .composite(cells)
  .png()
  .toFile('icon-ideas/final-sheet.png')
