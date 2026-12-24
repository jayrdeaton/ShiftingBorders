import type { BorderTopology } from './loadTopology'

// On a phone the borders come with the app, so they're there offline.
export async function loadTopology(): Promise<BorderTopology> {
  return require('../public/borders.json') as BorderTopology
}
