import type { BorderFile } from './territories'

export async function loadFile(name: 'territories' | 'states'): Promise<BorderFile> {
  const response = await fetch(`/${name}.json`)
  if (!response.ok) throw new Error(`The borders didn't load (${response.status})`)
  return (await response.json()) as BorderFile
}
