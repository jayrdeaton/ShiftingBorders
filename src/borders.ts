import { inPolygons, type LonLat } from '@tastic/map/geo'
import { feature } from 'topojson-client'

import { loadTopology } from './loadTopology'

export const FIRST_YEAR = 1500
export const LAST_YEAR = 2026

// One version of a territory: its outline from one date to the next. `s` and `e` are decimal years, `from` and `to` the dates
// as OpenHistoricalMap has them ('1763-02-10', '1763'), `a` its size for ordering, `c` its color and `at` where its name goes. `x` marks one that fills
// land OpenHistoricalMap leaves blank, with approximate borders and dates: 1 from Cliopatria, 2 from historical-basemaps, which
// has a map for some years, peoples as well as states, shown until the next.
export type Territory = { n: string; s: number; e: number; from: string; to?: string; a: number; c: number; at: LonLat; x?: 1 | 2 }
export type Border = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, Territory>

export async function loadBorders(): Promise<Border[]> {
  const topology = await loadTopology()
  return feature(topology, topology.objects.borders).features.filter((one) => one.geometry) as Border[]
}

// A year is shown as it was at its middle, so a change shows in the year after it at the latest.
export const momentOf = (year: number) => year + 0.5
export const isOn = ({ s, e }: Territory, year: number) => s <= momentOf(year) && e > momentOf(year)

// The smallest territory at a spot, as it's the one drawn on top.
export function territoryAt(borders: readonly Border[], [lon, lat]: LonLat): Border | null {
  let found: Border | null = null
  for (const border of borders) {
    if (found && border.properties.a >= found.properties.a) continue
    const { geometry } = border
    if (inPolygons(geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates, lon, lat)) found = border
  }
  return found
}

// How many outlines start or end in each year, for the bars over the slider. historical-basemaps' all change at once, in the
// years it has a map for, so they're left out.
export function changesByYear(borders: readonly Border[]): number[] {
  const counts = Array<number>(LAST_YEAR - FIRST_YEAR + 1).fill(0)
  for (const { properties } of borders) {
    if (properties.x === 2) continue
    for (const at of [properties.s, properties.e]) {
      const index = Math.floor(at) - FIRST_YEAR
      if (index > 0 && index < counts.length) counts[index]++
    }
  }
  return counts
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(date: string): string {
  const [year, month, day] = date.split('-')
  if (!month) return year
  const name = MONTHS[Number(month) - 1]
  return day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`
}

export const formatDates = ({ from, to, x }: Territory) => (x ? `about ${from} to ${to}` : to ? `${formatDate(from)} to ${formatDate(to)}` : `Since ${formatDate(from)}`)

// One letter from each block of 256 the names use, as MapLibre fetches its lettering a block at a time.
export function letterBlocks(borders: readonly Border[]): string {
  const blocks = new Map<number, string>()
  for (const { properties } of borders) for (const letter of properties.n) blocks.set((letter.codePointAt(0) ?? 0) >> 8, letter)
  return [...blocks.values()].join(' ')
}
