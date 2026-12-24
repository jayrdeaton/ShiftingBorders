import { Asset } from 'expo-asset'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'

// The borders as map tiles (scripts/pack.mjs), one file that comes with the app and MapLibre opens by itself. .db is an ending
// Metro already takes as an asset.
const FILE = require('../assets/borders.db') as number

// Where the map reads it from, null until it's found.
export function useBorderTiles(): string | null {
  const [url, setUrl] = useState(() => (Platform.OS === 'web' ? `pmtiles://${Asset.fromModule(FILE).uri}` : null))
  useEffect(() => {
    if (url) return
    Asset.fromModule(FILE)
      .downloadAsync()
      .then(({ localUri }) => localUri && setUrl(`pmtiles://${localUri}`))
      .catch(() => {})
  }, [url])
  return url
}
