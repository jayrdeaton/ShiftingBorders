import type { GeometryCollection, Topology } from 'topojson-specification'

import type { Territory } from './borders'

export type BorderTopology = Topology<{ borders: GeometryCollection<Territory> }>

export async function loadTopology(): Promise<BorderTopology> {
  const response = await fetch('/borders.json')
  if (!response.ok) throw new Error(`The borders didn't load (${response.status})`)
  return (await response.json()) as BorderTopology
}
