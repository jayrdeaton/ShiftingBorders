// How much land each territory covers in km2, to two figures: its outline often takes in the sea round it, so its spots on a grid
// are counted where Natural Earth (public domain) has land, lakes left out. None for one too small for the grid to size.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const KEPT = join(dirname(fileURLToPath(import.meta.url)), '..', '.land')
const URL_50M = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries_lakes.geojson'
const CELL = 0.1
const COLS = Math.round(360 / CELL)
const ROWS = Math.round(180 / CELL)
const KM = 111.2
const FEWEST = 40

const polygonsOf = (geometry) => (!geometry ? [] : geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)

// Calls `run(row, from, to)` for each stretch of cells whose middles lie inside.
function stretches(geometry, run, cell = CELL) {
  const [rowsIn, cols] = [Math.round(180 / cell), Math.round(360 / cell)]
  const rows = new Map()
  for (const polygon of polygonsOf(geometry))
    for (const ring of polygon)
      for (let i = 0; i + 1 < ring.length; i++) {
        const [x1, y1] = ring[i]
        const [x2, y2] = ring[i + 1]
        if (y1 === y2) continue
        const [low, high] = y1 < y2 ? [y1, y2] : [y2, y1]
        for (let row = Math.max(0, Math.ceil((low + 90) / cell - 0.5)); row < rowsIn && -90 + (row + 0.5) * cell < high; row++) {
          const at = x1 + ((-90 + (row + 0.5) * cell - y1) / (y2 - y1)) * (x2 - x1)
          const here = rows.get(row)
          if (here) here.push(at)
          else rows.set(row, [at])
        }
      }
  for (const [row, at] of rows) {
    at.sort((a, b) => a - b)
    for (let i = 0; i + 1 < at.length; i += 2) run(row, Math.max(0, Math.ceil((at[i] + 180) / cell - 0.5)), Math.min(cols, Math.ceil((at[i + 1] + 180) / cell - 0.5)))
  }
}

async function landCells() {
  const file = join(KEPT, 'countries.geojson')
  if (!existsSync(file)) {
    mkdirSync(KEPT, { recursive: true })
    const response = await fetch(URL_50M)
    if (!response.ok) throw new Error(`Natural Earth: ${response.status}`)
    writeFileSync(file, await response.text())
  }
  const land = new Uint8Array(COLS * ROWS)
  for (const { geometry } of JSON.parse(readFileSync(file, 'utf8')).features) stretches(geometry, (row, from, to) => land.fill(1, row * COLS + from, row * COLS + to))
  return land
}

// Whether a spot is at sea or beside it, within a cell or so: what the open Pacific joins on to, so not a lake or the Caspian.
export async function seaside() {
  const land = await landCells()
  const sea = new Uint8Array(COLS * ROWS)
  const next = [Math.round(ROWS / 2) * COLS + 100]
  sea[next[0]] = 1
  while (next.length) {
    const at = next.pop()
    const [row, col] = [Math.floor(at / COLS), at % COLS]
    for (const cell of [row * COLS + ((col + 1) % COLS), row * COLS + ((col + COLS - 1) % COLS), row ? at - COLS : at, row < ROWS - 1 ? at + COLS : at]) {
      if (land[cell] || sea[cell]) continue
      sea[cell] = 1
      next.push(cell)
    }
  }
  return ([lon, lat]) => {
    const [col, row] = [Math.floor((lon + 180) / CELL), Math.floor((lat + 90) / CELL)]
    for (let r = Math.max(0, row - 1); r <= Math.min(ROWS - 1, row + 1); r++) for (let c = col - 1; c <= col + 1; c++) if (sea[r * COLS + ((c + COLS) % COLS)]) return true
    return false
  }
}

export async function landAreas(features) {
  const land = await landCells()
  // The land cells up to each one in its row, so a stretch is one sum.
  const upTo = new Uint16Array((COLS + 1) * ROWS)
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) upTo[row * (COLS + 1) + col + 1] = upTo[row * (COLS + 1) + col] + land[row * COLS + col]
  return features.map(({ geometry }) => {
    let [cells, km2] = [0, 0]
    stretches(geometry, (row, from, to) => {
      const n = upTo[row * (COLS + 1) + Math.max(from, to)] - upTo[row * (COLS + 1) + from]
      cells += n
      km2 += n * (CELL * KM) ** 2 * Math.cos(((-90 + (row + 0.5) * CELL) * Math.PI) / 180)
    })
    return cells < FEWEST ? 0 : Number(km2.toPrecision(2))
  })
}

// A place's cells, to tell how much of it changed. One smaller than MANY cells of land gets ones ten times as fine, sea and all.
const FINE = CELL / 10
const MANY = 400
export async function landShapes(features) {
  const land = await landCells()
  const cellsOf = (geometry, cell) => {
    const cells = new Map()
    const cols = Math.round(360 / cell)
    const isFine = cell === FINE
    stretches(
      geometry,
      (row, from, to) => {
        const size = Math.cos(((-90 + (row + 0.5) * cell) * Math.PI) / 180)
        for (let col = from; col < to; col++) if (isFine || land[row * COLS + col]) cells.set(row * cols + col, size)
      },
      cell
    )
    return cells
  }
  return (index) => {
    const { geometry } = features[index]
    const coarse = cellsOf(geometry, CELL)
    let fine
    return { coarse, fine: () => (fine ??= cellsOf(geometry, FINE)), isSmall: coarse.size < MANY }
  }
}
// The land only one of two shapes has, as a share of the larger.
export function shareChanged(a, b) {
  const [one, other] = a.isSmall && b.isSmall ? [a.fine(), b.fine()] : [a.coarse, b.coarse]
  const sum = (cells) => cells.values().reduce((total, size) => total + size, 0)
  let both = 0
  for (const [cell, size] of one) if (other.has(cell)) both += size
  const [first, second] = [sum(one), sum(other)]
  return first + second === 0 ? 0 : (first + second - 2 * both) / Math.max(first, second)
}
