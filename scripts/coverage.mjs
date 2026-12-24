// How much of the world's land (Antarctica aside) has a territory on it, by year, from public/borders.json: 4,000 spots
// spread evenly over the globe, those on today's land kept (How Big?'s outlines, or another GeoJSON handed in).
import { readFileSync } from 'node:fs'

import { feature } from 'topojson-client'

const inRing = (ring, x, y) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > y !== ring[j][1] > y && x < ((ring[j][0] - ring[i][0]) * (y - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside
  return inside
}
const boxed = (one) => {
  const parts = one.geometry.type === 'Polygon' ? [one.geometry.coordinates] : one.geometry.coordinates
  return { ...one.properties, parts: parts.map((rings) => ({ rings, xs: rings[0].reduce(([a, b], [x]) => [Math.min(a, x), Math.max(b, x)], [999, -999]), ys: rings[0].reduce(([a, b], [, y]) => [Math.min(a, y), Math.max(b, y)], [999, -999]) })) }
}
const holds = (one, x, y) => one.parts.some(({ rings, xs, ys }) => x >= xs[0] && x <= xs[1] && y >= ys[0] && y <= ys[1] && inRing(rings[0], x, y) && !rings.slice(1).some((hole) => inRing(hole, x, y)))

const land = JSON.parse(readFileSync(process.argv[2] ?? new URL('../../HowBig/src/data/countries-10m.json', import.meta.url), 'utf8'))
  .features.filter((one) => one.geometry)
  .map(boxed)
const topo = JSON.parse(readFileSync(new URL('../public/borders.json', import.meta.url), 'utf8'))
const borders = feature(topo, topo.objects.borders)
  .features.filter((one) => one.geometry)
  .map(boxed)
const nameOf = (one) => one.name ?? one.NAME ?? one.ADMIN
const spots = []
for (let i = 0; i < 4000; i++) {
  const y = (Math.asin(1 - (2 * (i + 0.5)) / 4000) * 180) / Math.PI
  const x = ((i * 137.50776405) % 360) - 180
  const on = y > -60 && land.find((one) => holds(one, x, y))
  if (on) spots.push({ x, y, name: nameOf(on), by: borders.filter((one) => holds(one, x, y)) })
}
console.log(`${spots.length} spots on land`)
for (const year of [1500, 1550, 1600, 1650, 1700, 1750, 1800, 1850, 1880, 1900, 1914, 1920, 1938, 1950, 1970, 1990, 2010, 2026]) {
  const here = spots.map((spot) => ({ ...spot, n: spot.by.filter((one) => one.s <= year + 0.5 && one.e > year + 0.5).length }))
  const empty = {}
  for (const spot of here) if (spot.n === 0) empty[spot.name] = (empty[spot.name] ?? 0) + 1
  const share = (n) => `${Math.round((100 * n) / here.length)}%`.padStart(4)
  console.log(
    year,
    share(here.filter((s) => s.n > 0).length),
    'covered,',
    share(here.filter((s) => s.n > 1).length),
    'overlapping; emptiest:',
    Object.entries(empty)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([n, c]) => `${n} ${c}`)
      .join(', ')
  )
}
