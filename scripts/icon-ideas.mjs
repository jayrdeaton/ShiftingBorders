// Draws icon ideas from the borders themselves into icon-ideas/ (borrows resvg from HexFleet).
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { feature } from 'topojson-client'

const { Resvg } = createRequire(new URL('../../HexFleet/package.json', import.meta.url))('@resvg/resvg-js')
const topo = JSON.parse(readFileSync('public/borders.json'))
const borders = feature(topo, topo.objects.borders).features.filter((f) => f.geometry)
const land = JSON.parse(readFileSync(new URL('../../HowBig/src/data/countries-10m.json', import.meta.url))).features
const at = (year) => borders.filter(({ properties: p }) => p.s <= year + 0.5 && p.e > year + 0.5).sort((a, b) => b.properties.a - a.properties.a)

const S = 1024
const R = Math.PI / 180
// Lambert equal-area for a flat close-up, orthographic for a globe (what's round the back goes on the rim).
function projection([lon0, lat0], scale, [cx, cy], globe) {
  const s0 = Math.sin(lat0 * R),
    c0 = Math.cos(lat0 * R)
  return ([lon, lat]) => {
    const l = (lon - lon0) * R,
      s = Math.sin(lat * R),
      c = Math.cos(lat * R)
    const x = c * Math.sin(l),
      y = c0 * s - s0 * c * Math.cos(l),
      z = s0 * s + c0 * c * Math.cos(l)
    const k = globe ? (z < 0 ? 1 / (Math.hypot(x, y) || 1) : 1) : Math.sqrt(2 / Math.max(0.02, 1 + z))
    return [cx + scale * k * x, cy - scale * k * y]
  }
}
// Specks are left out, as is what lies far off the icon: at this size they're blots, and far-off shapes stretch without end.
const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) / 2)
const EDGE = 60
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
const pathOf = (g, project) =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
    .flat()
    .map((ring) => trim(ring.map(project)))
    .filter((ring) => ring.length > 2 && area(ring) > 160)
    .map((ring) => 'M' + ring.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z')
    .join('')

const VIVID = ['#d9606f', '#4f93c4', '#f0bb5c', '#74ab52', '#a678bb', '#e88c55', '#43b3a4', '#c98240', '#8593e4', '#d273a0', '#a6b843', '#8493a3']
const SEPIA = ['#c9a77a', '#b8976b', '#dcc08f', '#a98a60', '#c4ab86', '#d3b07c', '#b39c78', '#ba9058', '#cdb794', '#c0a071', '#d8c59c', '#ab946f']
const OLD = { sea: '#efe2c2', land: '#e2cfa4', line: '#5b4226', colors: SEPIA }
const NEW = { sea: '#25689f', land: '#d9dcc0', line: '#1d2b38', colors: VIVID }

function map(year, look, project, width, id) {
  const coast = land.map((f) => pathOf(f.geometry, project)).join('')
  const fills = at(year)
    .map((f) => `<path d="${pathOf(f.geometry, project)}" fill="${look.colors[f.properties.c]}" stroke="${look.line}" stroke-width="${width}" stroke-linejoin="round" fill-rule="evenodd"/>`)
    .join('')
  return `<clipPath id="${id}"><path d="${coast}"/></clipPath><rect width="${S}" height="${S}" fill="${look.sea}"/><path d="${coast}" fill="none" stroke="${look.line}" stroke-width="${width * 2}" stroke-linejoin="round"/><path d="${coast}" fill="${look.land}" stroke="${look.land}" stroke-width="1"/><g clip-path="url(#${id})">${fills}</g>`
}
const thumb = (x, top, bottom) => `<rect x="${x - 13}" y="${top}" width="26" height="${bottom - top}" rx="13" fill="#000" opacity="0.3" transform="translate(6 6)"/><rect x="${x - 13}" y="${top}" width="26" height="${bottom - top}" rx="13" fill="#fff"/>`
const knob = (x, y) => `<circle cx="${x + 5}" cy="${y + 7}" r="62" fill="#000" opacity="0.3"/><circle cx="${x}" cy="${y}" r="62" fill="#fff"/><path d="M${x - 14},${y - 24}l-24,24l24,24M${x + 14},${y - 24}l24,24l-24,24" fill="none" stroke="#25689f" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`
const halves = (x, a, b) => `<clipPath id="l"><rect width="${x}" height="${S}"/></clipPath><clipPath id="r"><rect x="${x}" width="${S - x}" height="${S}"/></clipPath><g clip-path="url(#l)">${a}</g><g clip-path="url(#r)">${b}</g>`

const europe = projection([18.5, 48.5], 2100, [512, 500])
const slider = halves(512, map(1914, OLD, europe, 5, 'a'), map(2026, NEW, europe, 5, 'b')) + thumb(512, -40, S + 40) + knob(512, 800)

const ball = projection([33, 34], 440, [512, 512], true)
const globe = `<defs><radialGradient id="glow"><stop offset="0.86" stop-color="#6fb8ff" stop-opacity="0.9"/><stop offset="1" stop-color="#6fb8ff" stop-opacity="0"/></radialGradient><radialGradient id="shade" cx="0.38" cy="0.32" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.42"/></radialGradient><clipPath id="ball"><circle cx="512" cy="512" r="440"/></clipPath></defs><rect width="${S}" height="${S}" fill="#04070d"/><circle cx="512" cy="512" r="506" fill="url(#glow)"/><g clip-path="url(#ball)">${halves(512, map(1914, OLD, ball, 3.5, 'a'), map(2026, NEW, ball, 3.5, 'b'))}<circle cx="512" cy="512" r="440" fill="url(#shade)"/></g>` + thumb(512, 30, S - 30)

const near = projection([24, 52], 3150, [512, 500])
const poland = [
  [1635, /^Poland-Lithuania|^Polish/, '#f7dc9b', 0.95],
  [1930, /Poland|Polish Republic/, '#f0a04b', 0.95],
  [2026, /^Poland$/, '#d1495b', 1]
]
  .map(([year, name, color, opacity]) => {
    const found = at(year)
      .filter((f) => name.test(f.properties.n))
      .sort((a, b) => b.properties.a - a.properties.a)
      .slice(0, 1)
    console.log(
      year,
      found.map((f) => f.properties.n)
    )
    return found.map((f) => `<path d="${pathOf(f.geometry, near)}" fill="${color}" fill-opacity="${opacity}" stroke="#fff" stroke-width="13" stroke-linejoin="round" fill-rule="evenodd"/>`).join('')
  })
  .join('')
const coast = land.map((f) => pathOf(f.geometry, near)).join('')
const layers = `<clipPath id="c"><path d="${coast}"/></clipPath><rect width="${S}" height="${S}" fill="#25689f"/><path d="${coast}" fill="#8fae86"/><g clip-path="url(#c)">${poland}</g>`

const png = (body, width) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${S} ${S}">${body}</svg>`, { fitTo: { mode: 'width', value: width } }).render().asPng()
const ideas = { slider, globe, layers }
let sheet = '<rect width="1500" height="640" fill="#e9edf2"/>'
Object.entries(ideas).forEach(([name, body], i) => {
  const big = png(body, S)
  writeFileSync(`icon-ideas/${name}.png`, big)
  const uri = 'data:image/png;base64,' + big.toString('base64')
  const icon = (x, y, w) => `<clipPath id="i${name}${w}"><rect x="${x}" y="${y}" width="${w}" height="${w}" rx="${w * 0.225}"/></clipPath><image x="${x}" y="${y}" width="${w}" height="${w}" xlink:href="${uri}" clip-path="url(#i${name}${w})"/>`
  sheet += icon(50 + i * 480, 40, 440) + icon(70 + i * 480, 515, 90) + icon(200 + i * 480, 530, 60) + icon(300 + i * 480, 540, 40)
})
writeFileSync('icon-ideas/sheet.png', new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1500 640">${sheet}</svg>`).render().asPng())
