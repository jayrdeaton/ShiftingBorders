import { FIRST_YEAR } from './territories'

// Twelve colors, so neighbors can always differ (the build script picks each territory's).
const COLORS = ['#d1495b', '#3a7ca5', '#edae49', '#5b8e3e', '#8e5ea2', '#e07a3f', '#2a9d8f', '#b5651d', '#6c7fd8', '#c2577e', '#8a9a2b', '#5f6b7a']
// The map is an old one in 1500 and brightens to today's by this year (Jay, 2026-12-24).
const FULL_COLOR_YEAR = 1960
// A step of this many years looks the same as every one, and the map is painted again only as it changes.
const STEP = 5
const INK = [128, 104, 74]
const MOST_INK = 0.6
export const PAPER = '#d2b684'
const MOST_PAPER = 0.6

const ageOf = (year: number) => 1 - Math.min(1, Math.max(0, (Math.floor(year / STEP) * STEP - FIRST_YEAR) / (FULL_COLOR_YEAR - FIRST_YEAR)))

function faded(color: string, share: number): string {
  const mixed = INK.map((ink, i) => Math.round(parseInt(color.slice(1 + i * 2, 3 + i * 2), 16) * (1 - share) + ink * share))
  return `#${mixed.map((part) => part.toString(16).padStart(2, '0')).join('')}`
}

export const agedColors = (year: number) => COLORS.map((color) => faded(color, MOST_INK * ageOf(year)))
// How much old paper lies over the whole map.
export const paperOf = (year: number) => MOST_PAPER * ageOf(year)
export const paintingOf = (year: number) => ageOf(year)
