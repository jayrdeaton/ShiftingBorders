import type { ShoreFile } from './shoreline'
import type { BorderFile, Flag } from './territories'

// On a phone it comes with the app, so it's there offline. Each is read only when it's asked for.
export async function loadFile(name: 'territories' | 'states'): Promise<BorderFile> {
  return (name === 'states' ? require('../public/states.json') : require('../public/territories.json')) as BorderFile
}

export async function loadFlagFile(): Promise<Flag[]> {
  return require('../public/flags.json') as Flag[]
}

export async function loadShoreFile(): Promise<ShoreFile> {
  return require('../public/shore.json') as ShoreFile
}
