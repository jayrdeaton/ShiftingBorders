import type { LonLat } from '@tastic/map/geo'

import { loadFile, loadFlagFile } from './loadFile'

export const FIRST_YEAR = 1500
export const LAST_YEAR = 2026

// One version of a territory, from one date to the next, by its place in the list (its `i` in the map's tiles). `s` and `e` are
// decimal years, `from` and `to` the dates as OpenHistoricalMap has them ('1763-02-10', '1763'), `at` where its name goes, `km`
// its land in km2 and `f` its facts. `x` marks one that fills land OpenHistoricalMap leaves blank, with approximate borders and
// dates: 1 from Cliopatria, 2 from historical-basemaps, which has a map for some years, peoples as well as states. `c` is on the
// first of a place's outlines only: the years its borders changed (scripts/changes.mjs). `w` and `v` are why it
// began and ended, by their place in the file's `reasons`.
export type Territory = { n: string; s: number; e: number; from: string; to?: string; at: LonLat; km?: number; f?: number; x?: 1 | 2; c?: number[]; w?: number; v?: number }
// [name, from, to], in years, null where Wikidata has none.
export type Dated = [string, number | null, number | null]
// The same for a flag, by its place in the list of them (scripts/build-flags.mjs).
export type DatedFlag = [number, number | null, number | null]
// Who made a flag's picture, its license, the license's own page if it has one, and the picture's name on Wikimedia Commons.
export type FlagCredit = [by: string, license: string, url: string | null, file: string]
// How many times as wide as it's high, the picture, a WebP in base64, and its credit where it needs one.
export type Flag = [number, string, FlagCredit?]
// What Wikidata says of a state or a people (scripts/build-facts.mjs).
export type Facts = { about?: string; article?: string; history?: string; began?: number; ended?: number; capital?: Dated[]; ruler?: Dated[]; government?: Dated[]; language?: string[]; money?: Dated[]; faith?: string[]; people?: [number, number][]; before?: string[]; after?: string[]; flags?: DatedFlag[] }
// The app's own file (scripts/pack.mjs). The outlines are the map's: here they're only packed, for a tap (tapped.ts).
export type BorderFile = { territories: Territory[]; facts: Facts[]; reasons: string[]; lines: string; rings: string; count: number; transform: { scale: [number, number]; translate: [number, number] } }

export const loadBorders = (): Promise<BorderFile> => loadFile('territories')
// The states and provinces inside the countries, in the same form.
export const loadStates = (): Promise<BorderFile> => loadFile('states')

// Read once, when a flag is first to be shown. Without them the drawer has none.
let flags: Promise<Flag[]> | undefined
export const loadFlags = () => (flags ??= loadFlagFile().catch(() => ((flags = undefined), [])))

// A year is shown as it was at its middle, so a change shows in the year after it at the latest.
export const momentOf = (year: number) => year + 0.5
export const isOn = ({ s, e }: Territory, year: number) => s <= momentOf(year) && e > momentOf(year)
// Which of them are on the map in a year. Play asks for every year, so each is only looked at once.
export function shownIn(territories: readonly Territory[], year: number): number[] {
  const at = momentOf(year)
  const shown: number[] = []
  for (let i = 0; i < territories.length; i++) {
    const { s, e } = territories[i]
    if (s <= at && e > at) shown.push(i)
  }
  return shown
}
// The first year on the slider that shows it.
export const firstYearOf = ({ s }: Territory) => Math.max(FIRST_YEAR, Math.ceil(s - 0.5))
export const lastYearOf = ({ e }: Territory) => Math.min(LAST_YEAR, Math.ceil(e - 0.5) - 1)

// How many outlines start or end in each year, for the bars over the slider. historical-basemaps' all change at once, in the
// years it has a map for, so they're left out.
export function changesByYear(territories: readonly Territory[]): number[] {
  const counts = Array<number>(LAST_YEAR - FIRST_YEAR + 1).fill(0)
  for (const { s, e, x } of territories) {
    if (x === 2) continue
    for (const at of [s, e]) {
      const index = Math.floor(at) - FIRST_YEAR
      if (index > 0 && index < counts.length) counts[index]++
    }
  }
  return counts
}

// One letter from each block of 256 the names use, as MapLibre fetches its lettering a block at a time.
export function letterBlocks(territories: readonly Territory[]): string {
  const blocks = new Map<number, string>()
  for (const { n } of territories) for (const letter of n) blocks.set((letter.codePointAt(0) ?? 0) >> 8, letter)
  return [...blocks.values()].join(' ')
}
