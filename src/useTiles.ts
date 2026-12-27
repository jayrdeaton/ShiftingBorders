import { Asset } from 'expo-asset'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'

// The map tiles that come with the app, each one file that MapLibre opens by itself: the borders, the same line by line
// (scripts/pack.mjs), and the shore (scripts/build-shore.mjs). .db is an ending Metro already takes as an asset.
const FILES = { borders: require('../assets/borders.db') as number, lines: require('../assets/lines.db') as number, shore: require('../assets/shore.db') as number }
export type TileUrls = Record<keyof typeof FILES, string>

const urlsOf = (uriOf: (asset: Asset) => string | null): TileUrls | null => {
  const urls = Object.entries(FILES).map(([name, file]) => [name, uriOf(Asset.fromModule(file))])
  return urls.every(([, uri]) => uri) ? (Object.fromEntries(urls.map(([name, uri]) => [name, `pmtiles://${uri}`])) as TileUrls) : null
}

// Where the map reads them from, null until they're found.
export function useTiles(): TileUrls | null {
  const [urls, setUrls] = useState(() => (Platform.OS === 'web' ? urlsOf(({ uri }) => uri) : null))
  useEffect(() => {
    if (urls) return
    Promise.all(Object.values(FILES).map((file) => Asset.fromModule(file).downloadAsync()))
      .then(() => setUrls(urlsOf(({ localUri }) => localUri)))
      .catch(() => {})
  }, [urls])
  return urls
}
