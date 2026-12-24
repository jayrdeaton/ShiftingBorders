import type { BorderFile } from './territories'

// On a phone it comes with the app, so it's there offline.
export async function loadFile(): Promise<BorderFile> {
  return require('../public/territories.json') as BorderFile
}
