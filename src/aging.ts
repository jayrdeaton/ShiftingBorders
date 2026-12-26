import { FIRST_YEAR } from './territories'

// Twelve colors, so neighbors can always differ (the build script picks each territory's).
const COLORS = ['#d1495b', '#3a7ca5', '#edae49', '#5b8e3e', '#8e5ea2', '#e07a3f', '#2a9d8f', '#b5651d', '#6c7fd8', '#c2577e', '#8a9a2b', '#5f6b7a']
// The map is an old one in 1500 and brightens to today's by this year (Jay, 2026-12-24).
const FULL_COLOR_YEAR = 1960
// A step of this many years looks the same as every one, and the map is painted again only as it changes.
const STEP = 5
const INK = '#80684a'
// More than this and neighbors are hard to tell apart (Jay, 2026-12-26).
const MOST_INK = 0.4
export const PAPER = '#d2b684'
const MOST_PAPER = 0.6
// Little of it over the sea, which stops looking like water (Jay, 2026-12-26).
const MOST_SEA_PAPER = 0.2

const ageOf = (year: number) => 1 - Math.min(1, Math.max(0, (Math.floor(year / STEP) * STEP - FIRST_YEAR) / (FULL_COLOR_YEAR - FIRST_YEAR)))

const partsOf = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
function mixed(color: string, into: string, share: number): string {
  const other = partsOf(into)
  return `#${partsOf(color)
    .map((part, i) =>
      Math.round(part * (1 - share) + other[i] * share)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}

export const agedColors = (year: number) => COLORS.map((color) => mixed(color, INK, MOST_INK * ageOf(year)))
// How much old paper lies over the whole map, the sea with it.
export const seaPaperOf = (year: number) => MOST_SEA_PAPER * ageOf(year)
// And how much more under the water, so that the land has all of its paper with both.
export const landPaperOf = (year: number) => 1 - (1 - MOST_PAPER * ageOf(year)) / (1 - seaPaperOf(year))
// The glow round the globe, faded as the ocean beside it is.
export const agedGlow = (color: string, year: number) => mixed(color, PAPER, seaPaperOf(year))
export const paintingOf = (year: number) => ageOf(year)
