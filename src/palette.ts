import { defaultColors, getContrastRatio, getOklch, getTriadicPalette, type SeedColor, type TriadicPalette } from '@rific/auto-paper'

// The icon's: the sea of today's map and the brown of the old one, which the settings' toggles fill with.
export const PALETTE: TriadicPalette = { primary: '#2f6fa8', secondary: '#a65a18', tertiary: '#a65a18' }

// The settings' colors, with the app's own first so it can be picked again.
export const COLORS: SeedColor[] = [{ label: 'Map Blue', value: PALETTE.primary }, ...defaultColors]
export const paletteOf = (color: string): TriadicPalette => (color === PALETTE.primary ? PALETTE : getTriadicPalette(color, 'split-complementary', PALETTE.primary))

// The years the timeline highlights are the same brown much brighter, or a blue where the theme's color is
// too near it to tell apart, as red and yellow are.
const HIGHLIGHT = '#f0811f'
const OTHER_HIGHLIGHT = '#1e88e5'
const LEAST_APART = 0.22
function apart(one: string, other: string): number {
  const [a, b] = [one, other].map((color) => {
    const { l, c, h } = getOklch(color) ?? { l: 0, c: 0, h: 0 }
    const turn = (h * Math.PI) / 180
    return [l, c * Math.cos(turn), c * Math.sin(turn)]
  })
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}
export const highlightOver = (color: string): string => (apart(color, HIGHLIGHT) < LEAST_APART ? OTHER_HIGHLIGHT : HIGHLIGHT)

// Whether small text in a color reads on a surface, by the usual measure (WCAG AA).
export const isReadable = (color: string, surface: string): boolean => getContrastRatio(color, surface) >= 4.5
