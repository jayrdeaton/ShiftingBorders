import { GROUNDS, groundSpace, groundStyle, type LonLat, MAP_INK, type MapLayer, type MapSource, MapSurface, NO_FEATURES, terrainSources, useMapStyle, useSeaFloor, withoutBoundaries, withoutLabels, withoutRoads } from '@tastic/map'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'

import { type Border, isOn, letterBlocks, momentOf } from './borders'
import { useCamera } from './useCamera'

const GROUND = GROUNDS.vivid
const SPACE = groundSpace(GROUND)
// Twelve colors, so neighbors can always differ (the build script picks each territory's).
const COLORS = ['#d1495b', '#3a7ca5', '#edae49', '#5b8e3e', '#8e5ea2', '#e07a3f', '#2a9d8f', '#b5651d', '#6c7fd8', '#c2577e', '#8a9a2b', '#5f6b7a']
const FILL: MapLayer['paint'] = { 'fill-color': ['match', ['get', 'c'], ...COLORS.flatMap((color, i) => [i, color]), '#888888'] as never, 'fill-opacity': ['match', ['coalesce', ['get', 'x'], 0], 1, 0.4, 2, 0.3, 0.55] as never, 'fill-antialias': false }
const LINE: MapLayer['paint'] = { 'line-color': MAP_INK.text, 'line-width': 0.8, 'line-opacity': 0.75 }
// Approximate borders (Territory's `x`) are dashed, over a paler fill.
const DASHED: MapLayer['paint'] = { ...LINE, 'line-dasharray': [4, 3] }
const APPROXIMATE = ['has', 'x']
// Under the water, so a claim over the sea doesn't show and coasts are the map's own.
const UNDER = 'water'
const NAME_FONT = ['Noto Sans Bold']
const NAMES_REST_MS = 600

// How a year is put on the map, to compare on the slider: 'swap' hands the map that year's outlines alone, 'filter' gives it
// every outline once and changes the layers' filter.
export type Method = 'swap' | 'filter'

type Props = { borders: readonly Border[]; shown: readonly Border[]; year: number; method: Method; names: boolean; selected: Border | null; onTap: (at: LonLat) => void; width: number; height: number; covered: number }

const collect = (features: readonly GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: features as GeoJSON.Feature[] })

export function BorderMap({ borders, shown, year, method, names, selected, onTap, width, height, covered }: Props) {
  const fetched = useMapStyle(false, GROUND.land)
  const seaFloor = useSeaFloor()
  const style = useMemo(() => (fetched && seaFloor !== undefined ? groundStyle(withoutLabels(withoutRoads(withoutBoundaries(fetched))), GROUND, seaFloor) : null), [fetched, seaFloor])
  const [drawn, setDrawn] = useState<typeof style>(null)
  const layer = useRef<View>(null)
  const { camera, startCamera, gesture } = useCamera(layer, width, height, covered, (lon, lat) => onTap([lon, lat]))

  const terrain = useMemo(() => (style ? terrainSources(style, GROUND, drawn === style) : []), [style, drawn])
  const everything = useMemo(() => collect(borders), [borders])
  const outlines = useMemo(() => (method === 'filter' ? everything : collect(shown)), [method, everything, shown])
  // maplibre-gl 6.23 can keep an old tile of names for good when the year changes while it's still fetching their lettering,
  // so all of it is fetched as the map starts, for a name no one sees. The names also go in again, as a new collection,
  // once the year has rested, for a slider moved before that's done.
  const lettering = useMemo(() => collect([{ type: 'Feature', properties: { n: letterBlocks(borders) }, geometry: { type: 'Point', coordinates: startCamera.center } }]), [borders, startCamera])
  const [rested, setRested] = useState(shown)
  useEffect(() => {
    const timer = setTimeout(() => setRested(shown), NAMES_REST_MS)
    return () => clearTimeout(timer)
  }, [shown])
  const atRest = rested === shown
  const labels = useMemo(() => ({ ...collect(shown.map(({ properties }) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: properties.at } }))), atRest }), [shown, atRest])
  const picked = useMemo(() => (selected && isOn(selected.properties, year) ? collect([selected]) : NO_FEATURES), [selected, year])

  const sources = useMemo<MapSource[]>(() => {
    const at = momentOf(year)
    const now =
      method === 'filter'
        ? [
            ['<=', ['get', 's'], at],
            ['>', ['get', 'e'], at]
          ]
        : []
    const only = (...also: unknown[]) => (now.length + also.length > 0 ? { filter: ['all', ...now, ...also] as never } : {})
    const line = (id: string, paint: MapLayer['paint'], also: unknown) => ({ id, type: 'line', beforeId: UNDER, layout: { 'line-join': 'round' }, paint, ...only(also) }) as MapLayer
    return [
      ...terrain,
      {
        id: `borders-${method}`,
        data: outlines,
        tolerance: 0.2,
        layers: [{ id: `fill-${method}`, type: 'fill', beforeId: UNDER, paint: FILL, ...only() } as MapLayer, line(`line-${method}`, LINE, ['!', APPROXIMATE]), line(`dashed-${method}`, DASHED, APPROXIMATE)]
      },
      { id: 'picked', data: picked, tolerance: 0.2, layers: [{ id: 'picked-line', type: 'line', beforeId: UNDER, layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 3 } }] },
      { id: 'lettering', data: lettering, layers: [{ id: 'lettering', type: 'symbol', layout: { 'text-field': ['get', 'n'], 'text-font': NAME_FONT, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-opacity': 0 } } as MapLayer] },
      {
        id: 'names',
        data: names ? labels : NO_FEATURES,
        layers: [
          {
            id: 'names',
            type: 'symbol',
            layout: { 'text-field': ['get', 'n'], 'text-font': NAME_FONT, 'text-size': ['interpolate', ['linear'], ['get', 'a'], 500, 10, 60000, 12, 900000, 16], 'text-max-width': 7, 'symbol-sort-key': ['-', 0, ['get', 'a']], 'text-padding': 4 },
            paint: { 'text-color': MAP_INK.text, 'text-halo-color': MAP_INK.halo, 'text-halo-width': 1.4 }
          } as MapLayer
        ]
      }
    ]
  }, [terrain, outlines, lettering, labels, picked, year, method, names])

  // The gesture layer is there from the first render, as useWheel looks for it only then.
  return (
    <View style={StyleSheet.absoluteFill}>
      {style && <MapSurface mapStyle={style} camera={camera} startCamera={startCamera} sources={sources} space={SPACE} onReady={() => setDrawn(style)} width={width} height={height} />}
      <GestureDetector gesture={gesture}>
        <View ref={layer} style={StyleSheet.absoluteFill} />
      </GestureDetector>
    </View>
  )
}
