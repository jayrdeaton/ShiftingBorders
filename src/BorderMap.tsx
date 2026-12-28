import { canDrawNames, type GroundName, GROUNDS, groundSpace, groundStyle, type LonLat, MAP_INK, type MapCamera, type MapLayer, type MapSource, MapSurface, terrainSources, useMapStyle, useSeaFloor, withoutBoundaries, withoutLabels, withoutRoads } from '@tastic/map'
import type { MapProjection } from '@tastic/map/geo'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PixelRatio, Platform, StyleSheet, View } from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated'

import { agedColors, agedGlow, landPaperOf, paintingOf, PAPER, seaPaperOf } from './aging'
import { inRuns, type Outline, type Runs } from './shoreline'
import type { Extent } from './tapped'
import { letterBlocks, momentOf, type Territory } from './territories'
import { type Fit, STATES_ZOOM, useCamera } from './useCamera'
import { useTiles } from './useTiles'

const TILES = 'borders'
// The same borders line by line, and the shore in short pieces (shoreline.ts).
const LINES = 'lines'
const SHORE = 'shore'
// Under the water, so a claim over the sea doesn't show and coasts are the map's own.
const UNDER = 'water'
// The ground's ice at the South Pole (@tastic/map's poleIce.ts), whose last strip is over the water.
const POLE_ICE = 'pole-ice'
// The map's own tiles, whose sea the coasts are drawn along: the outlines are only good to about 5 km and would wander off them.
const BASE = 'openmaptiles'
// The ground's sea well clear of any coast (@tastic/map's openSea.ts), which hides where the map's sea stops short of the North Pole.
const OPEN_SEA = 'open-sea'
// The corners of lines too thin for them to show. Rounded ones have several times the points to draw.
const THIN_JOIN = 'miter'
// Android's map is drawn at two pixels a point at most and stretched to fit: filling the screen's own is most of a slow phone's
// frame (a Stylo 6 turns the globe at twice the rate), and hard to see. So the map is this much smaller than the screen, its zoom
// is that much further out, and the sizes on it are to be multiplied by this.
const DRAWN = Platform.OS === 'android' ? Math.min(1, 2 / PixelRatio.get()) : 1
const DRAWN_ZOOM = Math.log2(DRAWN)
const drawnCamera = (view: MapCamera): MapCamera => {
  'worklet'
  return { ...view, zoom: view.zoom + DRAWN_ZOOM, offset: { x: (view.offset?.x ?? 0) * DRAWN, y: (view.offset?.y ?? 0) * DRAWN } }
}
// Every coast, softer than a border between countries, so that the land's color doesn't look flooded where it stops (Jay,
// 2026-12-26). Fainter far out, where small islands are all coast. No lakes or rivers.
const COAST: MapSource = {
  id: 'coast',
  styleSource: BASE,
  layers: [{ id: 'coast', type: 'line', 'source-layer': 'water', beforeId: OPEN_SEA, filter: ['==', ['get', 'class'], 'ocean'], layout: { 'line-join': THIN_JOIN }, paint: { 'line-color': MAP_INK.text, 'line-width': ['interpolate', ['linear'], ['zoom'], DRAWN_ZOOM, 0.5 * DRAWN, 3 + DRAWN_ZOOM, 0.8 * DRAWN], 'line-opacity': ['interpolate', ['linear'], ['zoom'], DRAWN_ZOOM, 0.4, 3 + DRAWN_ZOOM, 0.55] } }]
}
// The states come in over this much of the zoom.
const STATES_FADE = 0.4
// How much white lies over the country or state picked out.
const PICKED_BRIGHT = 0.3
// How long the white line takes to come in, as it's ready a little after the place has lit up. It goes at once.
const OUTLINE_MS = 150
// iOS sets a layer's paint in no order, so a change of the length could come after the change it's for.
const GOES_MS = Platform.OS === 'web' ? 0 : OUTLINE_MS
const NAME_FONT = ['Noto Sans Bold']
// Lying on the globe rather than facing the screen, so the globe's own edge cuts them off as they go round it. MapLibre only looks
// for the ones that have about three times a second, and then fades them, so they showed through from the far side.
const FLAT = { 'text-pitch-alignment': 'map', 'text-rotation-alignment': 'viewport' } as const
// The larger places are named first, by their size on the map in a few steps. MapLibre Native draws each step of a tile's names apart, so with
// every size a step of its own the names were over half its work in a frame. The tiles have them largest first within a step, but
// with no steps a small one in one tile would take the room of a large one in the next.
const LARGEST_FIRST = ['step', ['get', 'a'], 4, 1000, 3, 8000, 2, 30000, 1, 100000, 0] as never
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
  // The country picked out, or else the state.
  selected: number | undefined
  selectedState: number | undefined
  // The white line round whichever it is.
  outline: Outline | null
  // The spot asked about, kept in sight as the drawer rises.
  spot: LonLat | null
  // For a place found by its name, its land in km2, which the map comes to show.
  spotKm: number | undefined
  spotIsState: boolean
  fit: Fit | null
  // How far the place picked out goes, and what to call if some of it is out of sight once the map has settled on it.
  extent: () => Extent | null
  onHidden: () => void
  // A tap at once, and then once it's known to be one alone, or not.
  onTouch: (at: LonLat | null, near: boolean) => void
  onTap: () => void
  onUntouch: () => void
  onNear: () => void
  onMove: () => void
  width: number
  height: number
  // How much of the foot of the screen the drawer covers.
  covered: number
}

// The map holds the borders of every year at once, as tiles, and shows a year's by a filter, so nothing is sent to it as the
// years go by.
export function BorderMap({ territories, year, names, ground: groundName, projection, selected, selectedState, outline, spot, spotKm, spotIsState, fit, extent, onHidden, onTouch, onTap, onUntouch, onNear, onMove, width, height, covered }: Props) {
  const ground = GROUNDS[groundName]
  const fetched = useMapStyle(false, ground.land)
  const seaFloor = useSeaFloor()
  const tiles = useTiles()
  const style = useMemo(() => {
    if (!fetched || !tiles || seaFloor === undefined) return null
    const painted = groundStyle(withoutLabels(withoutRoads(withoutBoundaries(fetched))), ground, seaFloor)
    return { ...painted, sources: { ...painted.sources, [TILES]: { type: 'vector' as const, url: tiles.borders }, [LINES]: { type: 'vector' as const, url: tiles.lines }, [SHORE]: { type: 'vector' as const, url: tiles.shore } } }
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
  const { camera, startCamera, gesture } = useCamera({ layer, width, height, covered, projection, spot, spotKm, spotIsState, isState: selectedState !== undefined, fit, extent, onHidden, onTouch, onTap, onUntouch, onNear, onMove })

  const drawnAs = useDerivedValue(() => drawnCamera(camera.value))

  const terrain = useMemo(() => (style ? terrainSources(style, ground, drawn === style) : []), [style, drawn, ground])
  // maplibre-gl 6.23 can keep an old tile of names for good when the year changes while it's still fetching their lettering,
  // so all of it is fetched as the map starts, for a name no one sees.
  const lettering = useMemo<GeoJSON.FeatureCollection>(() => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { n: letterBlocks(territories) }, geometry: { type: 'Point', coordinates: startCamera.center } }] }), [territories, startCamera])

  const painting = paintingOf(year)
  const paint = useMemo(
    () => ({
      fill: { 'fill-color': ['match', ['get', 'c'], ...agedColors(year).flatMap((color, i) => [i, color]), '#888888'] as never, 'fill-opacity': 0.55, 'fill-antialias': false } satisfies MapLayer['paint'],
      landPaper: { 'fill-color': PAPER, 'fill-opacity': landPaperOf(year), 'fill-antialias': false } satisfies MapLayer['paint'],
      seaPaper: { 'fill-color': PAPER, 'fill-opacity': seaPaperOf(year), 'fill-antialias': false } satisfies MapLayer['paint']
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the same paint until the age it's in changes
    [painting]
  )

  const canName = style !== null && canDrawNames(style)
  const sources = useMemo<MapSource[]>(() => {
    const filter = ['all', ['<=', ['get', 's'], momentOf(year)], ['>', ['get', 'e'], momentOf(year)]] as never
    const outlines = { 'source-layer': 'outlines', beforeId: UNDER } as const
    const states = { 'source-layer': 'states', beforeId: UNDER } as const
    const fadeIn = (most: number) => ['interpolate', ['linear'], ['zoom'], STATES_ZOOM + DRAWN_ZOOM, 0, STATES_ZOOM + DRAWN_ZOOM + STATES_FADE, most] as never
    // Hidden with nothing picked, as MapLibre goes through every outline for each layer that isn't, each year.
    const seen = (index: number | undefined) => ({ visibility: index === undefined ? 'none' : 'visible' }) as const
    // MapLibre Native draws a layer too clear to see all the same, a tenth of a slow phone's frame.
    const papered = { visibility: painting > 0 ? 'visible' : 'none' } as const
    // A layer keeps the tiles' layer it starts with, so the countries' borders and the states' have one each.
    const [ofCountry, ofState] = selected === undefined ? [null, outline] : [outline, null]
    const white = (id: string, sourceLayer: string, runs: Runs | undefined) => ({ id, type: 'line', 'source-layer': sourceLayer, layout: { 'line-join': 'round', 'line-cap': 'round', visibility: runs?.length ? 'visible' : 'none' }, paint: { 'line-opacity-transition': { duration: outline ? OUTLINE_MS : GOES_MS, delay: 0 }, 'line-opacity': outline ? 1 : 0, 'line-color': '#ffffff', 'line-width': 2 * DRAWN }, filter: inRuns(runs ?? []) }) as const
    const bright = { type: 'fill', paint: { 'fill-color': '#ffffff', 'fill-opacity': PICKED_BRIGHT, 'fill-antialias': false } } as const
    const isPicked = ['==', ['get', 'i'], selected ?? -1] as never
    const isPickedState = ['==', ['get', 'i'], selectedState ?? -1] as never
    const list: MapSource[] = [
      ...terrain,
      {
        id: 'borders',
        styleSource: TILES,
        layers: [
          { ...outlines, id: 'fill', type: 'fill', paint: paint.fill, filter },
          { id: 'states', type: 'line', 'source-layer': 'state_borders', beforeId: UNDER, minzoom: STATES_ZOOM + DRAWN_ZOOM, layout: { 'line-join': THIN_JOIN }, paint: { 'line-color': MAP_INK.text, 'line-width': 0.5 * DRAWN, 'line-opacity': fadeIn(0.65) }, filter },
          { id: 'line', type: 'line', 'source-layer': 'borders', beforeId: UNDER, layout: { 'line-join': THIN_JOIN }, paint: { 'line-color': MAP_INK.text, 'line-width': 0.8 * DRAWN, 'line-opacity': 0.9 }, filter }
        ]
      },
      // In the tiles too, as MapLibre Native puts the app's own shapes over every layer of the tiles', the names with them.
      {
        id: 'paper',
        styleSource: TILES,
        layers: [{ id: 'land-paper', type: 'fill', 'source-layer': 'paper', beforeId: UNDER, layout: papered, paint: paint.landPaper }]
      },
      // The land's paper again over the ice's last strip, or the pole has a pale disc on it.
      { id: 'pole-paper', styleSource: POLE_ICE, layers: [{ id: 'pole-paper', type: 'fill', filter: ['==', ['get', 'over'], true], layout: papered, paint: paint.landPaper }] },
      COAST,
      { id: 'sea-paper', styleSource: TILES, layers: [{ id: 'sea-paper', type: 'fill', 'source-layer': 'paper', layout: papered, paint: paint.seaPaper }] },
      // Over the paper, which would dull it.
      {
        id: 'picked',
        styleSource: TILES,
        layers: [
          { ...outlines, ...bright, id: 'picked-bright', layout: seen(selected), filter: isPicked },
          { ...states, ...bright, id: 'picked-state-bright', layout: seen(selectedState), filter: isPickedState }
        ]
      },
      // Its white line. On land that's its borders, which by the sea go under the water, so that they stop at the shore, and
      // elsewhere over it, for the ones across lakes. Along the sea it's the map's own shore, which the borders are too rough for.
      {
        id: 'picked-coastal',
        styleSource: LINES,
        layers: [
          { ...white('picked-coastal', 'lines', ofCountry?.coastal), beforeId: UNDER },
          { ...white('picked-state-coastal', 'state_lines', ofState?.coastal), beforeId: UNDER }
        ]
      },
      { id: 'picked-inland', styleSource: LINES, layers: [white('picked-inland', 'lines', ofCountry?.inland), white('picked-state-inland', 'state_lines', ofState?.inland)] },
      { id: 'picked-shore', styleSource: SHORE, layers: [white('picked-shore', 'shore', outline?.shore)] }
    ]
    if (!canName) return list
    return [
      ...list,
      { id: 'lettering', data: lettering, layers: [{ id: 'lettering', type: 'symbol', layout: { 'text-field': ['get', 'n'], 'text-font': NAME_FONT, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-opacity': 0 } } as MapLayer] },
      {
        id: 'names',
        styleSource: TILES,
        layers: [
          // Under the countries' names, which are placed first and keep their room.
          {
            id: 'state-names',
            type: 'symbol',
            'source-layer': 'state_names',
            minzoom: STATES_ZOOM + DRAWN_ZOOM,
            filter,
            layout: { visibility: names ? 'visible' : 'none', 'text-field': ['get', 'n'], 'text-font': NAME_FONT, 'symbol-sort-key': LARGEST_FIRST, ...FLAT, 'text-size': 10 * DRAWN, 'text-max-width': 7, 'text-padding': 4 * DRAWN },
            paint: { 'text-color': MAP_INK.text, 'text-halo-color': MAP_INK.halo, 'text-halo-width': DRAWN, 'text-opacity': fadeIn(0.8) }
          } as MapLayer,
          {
            id: 'names',
            type: 'symbol',
            'source-layer': 'names',
            filter,
            layout: { visibility: names ? 'visible' : 'none', 'text-field': ['get', 'n'], 'text-font': NAME_FONT, 'symbol-sort-key': LARGEST_FIRST, ...FLAT, 'text-size': ['interpolate', ['linear'], ['get', 'a'], 500, 10 * DRAWN, 60000, 12 * DRAWN, 900000, 16 * DRAWN], 'text-max-width': 7, 'text-padding': 4 * DRAWN },
            paint: { 'text-color': MAP_INK.text, 'text-halo-color': MAP_INK.halo, 'text-halo-width': 1.4 * DRAWN }
          } as MapLayer
        ]
      }
    ]
  }, [terrain, lettering, selected, selectedState, outline, year, names, paint, painting, canName])
  const glow = agedGlow(ground.glow.color, year)
  const space = useMemo(() => groundSpace({ ...ground, glow: { ...ground.glow, color: glow } }), [ground, glow])

  // The gesture layer is there from the first render, as useWheel looks for it only then.
  return (
    <View style={StyleSheet.absoluteFill}>
      {style && (
        <View style={[styles.drawn, { left: (width * (1 - DRAWN)) / 2, top: (height * (1 - DRAWN)) / 2, width: width * DRAWN, height: height * DRAWN, transform: [{ scale: 1 / DRAWN }] }]}>
          <MapSurface mapStyle={style} camera={DRAWN < 1 ? drawnAs : camera} startCamera={drawnCamera(startCamera)} sources={sources} space={space} onReady={() => setDrawn(style)} width={width * DRAWN} height={height * DRAWN} />
        </View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, styles.night, night]} pointerEvents='none' />
      <GestureDetector gesture={gesture}>
        <View ref={layer} style={[StyleSheet.absoluteFill, Platform.OS === 'android' && styles.cover]} />
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({ cover: { backgroundColor: COVER }, drawn: { position: 'absolute' }, night: { backgroundColor: '#000000' } })
