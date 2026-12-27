// When each place's borders changed, for the app's timeline to highlight: the slider's years it had other borders than before. Places are grouped and their outline of a year picked by the
// app's own code (src/search.ts, src/facts.ts).
import { registerHooks } from 'node:module'

import { landShapes, shareChanged } from './land.mjs'

// The app's imports leave out '.ts', which Node wants, and package.json doesn't call them modules, which they are.
registerHooks({
  resolve(specifier, context, next) {
    const isApp = specifier.startsWith('../src/') || (specifier.startsWith('./') && context.parentURL?.includes('/src/'))
    return isApp ? { ...next(specifier.endsWith('.ts') ? specifier : `${specifier}.ts`, context), format: 'module-typescript' } : next(specifier, context)
  }
})
const { placesOf } = await import('../src/search.ts')
const { holderIn } = await import('../src/facts.ts')

// Less than this much of a place isn't seen to change on the map. Counted from the last change given, so many small ones do add up.
const LEAST = 0.02

// The years, by the first of a place's outlines.
export async function changesOf(territories, features) {
  const shapeOf = await landShapes(features)
  const found = new Map()
  for (const { members, spans } of placesOf({ territories }, false)) {
    const changes = []
    const own = new Set(members)
    for (const [from, to] of spans) {
      let last
      let shape
      for (let year = from; year <= to; year++) {
        const index = holderIn(territories, members, year, own)
        if (index === last) continue
        last = index
        const next = shapeOf(index)
        if (shape && shareChanged(shape, next) < LEAST) continue
        if (shape) changes.push(year)
        shape = next
      }
    }
    if (changes.length) found.set(members[0], changes)
  }
  return found
}
