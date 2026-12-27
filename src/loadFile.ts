import type { ShoreFile } from './shoreline'
import type { BorderFile, Flag } from './territories'

async function load<T>(name: string): Promise<T> {
  const response = await fetch(`/${name}.json`)
  if (!response.ok) throw new Error(`${name}.json didn't load (${response.status})`)
  return (await response.json()) as T
}
export const loadFile = (name: 'territories' | 'states') => load<BorderFile>(name)
export const loadFlagFile = () => load<Flag[]>('flags')
export const loadShoreFile = () => load<ShoreFile>('shore')
