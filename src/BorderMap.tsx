import { canDrawNames, type GroundName, GROUNDS, groundSpace, groundStyle, type LonLat, MAP_INK, type MapLayer, type MapSource, MapSurface, terrainSources, useMapStyle, useSeaFloor, withoutBoundaries, withoutLabels, withoutRoads } from '@tastic/map'
import type { MapProjection } from '@tastic/map/geo'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { agedColors, paintingOf, PAPER, paperOf } from './aging'
import { letterBlocks, momentOf, type Territory } from './territories'
import { useBorderTiles } from './useBorderTiles'
import { useCamera } from './useCamera'

const TILES = 'borders'
// Under the water, so a claim over the sea doesn't show and coasts are the map's own.
const UNDER = 'water'
const NAME_FONT = ['Noto Sans Bold']
// Android draws the map behind the app's window, and can leave out a part of the window with nothing over the map, so something
// always is there, too faint to see (How Big?'s).
const COVER = 'rgba(0, 0, 0, 0.012)'
// How long the map takes to come out of the dark once it has first drawn. Before that Android shows MapLibre's own beige.
const DAWN_MS = 300
// And how long it's waited for at most, for a slow phone.
const DARK_AT_MOST_MS = 4000

type Props = {
  territories: readonly Territory[]
  year: number
  names: boolean
  ground: GroundName
  projection: MapProjection
  selected: number | undefined
  // The spot asked about, kept in sight as the drawer rises.
  spot: LonLat | null
  onTap: (at: LonLat) => void
  width: number
  height: number
  // How much of the foot of the screen the drawer covers.
  covered: number
}

// The map holds the borders of every year at once, as tiles, and shows a year's by a filter, so nothing is sent to it as the
// years go by.
export function BorderMap({ territories, year, names, ground: groundName, projection, selected, spot, onTap, width, height, covered }: Props) {
  const ground = GROUNDS[groundName]
  const fetched = useMapStyle(false, ground.land)
  const seaFloor = useSeaFloor()
  const tiles = useBorderTiles()
  const style = useMemo(() => {
    if (!fetched || !tiles || seaFloor === undefined) return null
    const painted = groundStyle(withoutLabels(withoutRoads(withoutBoundaries(fetched))), ground, seaFloor)
    return { ...painted, sources: { ...painted.sources, [TILES]: { type: 'vector' as const, url: tiles } } }
  }, [fetched, seaFloor, tiles, ground])
  const [drawn, setDrawn] = useState<typeof style>(null)
  const layer = useRef<View>(null)
  const dark = useSharedValue(1)
  const everDrawn = drawn !== null
  const mounted = style !== null
  useEffect(() => {
    if (!mounted) return
    const timer = setTimeout(() => (dark.value = withTiming(0, { duration: DAWN_MS })), everDrawn ? 0 : DARK_AT_MOST_MS)
    return () => clearTimeout(timer)
  }, [mounted, everDrawn, dark])
  const night = useAnimatedStyle(() => ({ opacity: dark.value }))
  const { camera, startCamera, gesture } = useCamera({ layer, width, height, covered, projection, spot, onTap })

  const terrain = useMemo(() => (style ? terrainSources(style, ground, drawn === style) : []), [style, drawn, ground])
  // maplibre-gl 6.23 can keep an old tile of names for good when the year changes while it's still fetching their lettering,
  // so all of it is fetched as the map starts, for a name no one sees.
  const lettering = useMemo<GeoJSON.FeatureCollection>(() => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { n: letterBlocks(territories) }, geometry: { type: 'Point', coordinates: startCamera.center } }] }), [territories, startCamera])

  const painting = paintingOf(year)
  const paint = useMemo(
    () => ({
      fill: { 'fill-color': ['match', ['get', 'c'], ...agedColors(year).flatMap((color, i) => [i, color]), '#888888'] as never, 'fill-opacity': 0.55, 'fill-antialias': false } satisfies MapLayer['paint'],
      paper: { 'fill-color': PAPER, 'fill-opacity': paperOf(year), 'fill-antialias': false } satisfies MapLayer['paint']
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the same paint until the age it's in changes
    [painting]
  )

  const canName = style !== null && canDrawNames(style)
  const sources = useMemo<MapSource[]>(() => {
    const filter = ['all', ['<=', ['get', 's'], momentOf(year)], ['>', ['get', 'e'], momentOf(year)]] as never
    const outlines = { 'source-layer': 'outlines', beforeId: UNDER } as const
    const list: MapSource[] = [
      ...terrain,
      {
        id: 'borders',
        styleSource: TILES,
        layers: [
          { ...outlines, id: 'fill', type: 'fill', paint: paint.fill, filter },
          { ...outlines, id: 'line', type: 'line', layout: { 'line-join': 'round' }, paint: { 'line-color': MAP_INK.text, 'line-width': 0.8, 'line-opacity': 0.75 }, filter },
          { ...outlines, id: 'picked', type: 'line', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 3 }, filter: ['==', ['get', 'i'], selected ?? -1] as never }
        ]
      },
      // In the tiles too, as MapLibre Native puts the app's own shapes over every layer of the tiles', the names with them.
      { id: 'paper', styleSource: TILES, layers: [{ id: 'paper', type: 'fill', 'source-layer': 'paper', paint: paint.paper }] }
    ]
    if (!canName) return list
    return [
      ...list,
      { id: 'lettering', data: lettering, layers: [{ id: 'lettering', type: 'symbol', layout: { 'text-field': ['get', 'n'], 'text-font': NAME_FONT, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-opacity': 0 } } as MapLayer] },
      {
        id: 'names',
        styleSource: TILES,
        layers: [
          {
            id: 'names',
            type: 'symbol',
            'source-layer': 'names',
            filter,
            layout: { visibility: names ? 'visible' : 'none', 'text-field': ['get', 'n'], 'text-font': NAME_FONT, 'text-size': ['interpolate', ['linear'], ['get', 'a'], 500, 10, 60000, 12, 900000, 16], 'text-max-width': 7, 'symbol-sort-key': ['-', 0, ['get', 'a']], 'text-padding': 4 },
            paint: { 'text-color': MAP_INK.text, 'text-halo-color': MAP_INK.halo, 'text-halo-width': 1.4 }
          } as MapLayer
        ]
      }
    ]
  }, [terrain, lettering, selected, year, names, paint, canName])
  const space = useMemo(() => groundSpace(ground), [ground])

  // The gesture layer is there from the first render, as useWheel looks for it only then.
  return (
    <View style={StyleSheet.absoluteFill}>
      {style && <MapSurface mapStyle={style} camera={camera} startCamera={startCamera} sources={sources} space={space} onReady={() => setDrawn(style)} width={width} height={height} />}
      <Animated.View style={[StyleSheet.absoluteFill, styles.night, night]} pointerEvents='none' />
      <GestureDetector gesture={gesture}>
        <View ref={layer} style={[StyleSheet.absoluteFill, Platform.OS === 'android' && styles.cover]} />
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({ cover: { backgroundColor: COVER }, night: { backgroundColor: '#000000' } })
