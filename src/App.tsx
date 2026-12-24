import type { LonLat } from '@tastic/map'
import { useEffect, useMemo, useState } from 'react'
import { Linking, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { BorderMap, type Method } from './BorderMap'
import { type Border, changesByYear, FIRST_YEAR, formatDates, isOn, LAST_YEAR, loadBorders, territoryAt } from './borders'
import { Button, Timeline } from './Timeline'
import { useSliderCheck } from './useSliderCheck'

const START_YEAR = 1914
const CHECKING = process.env.EXPO_PUBLIC_CHECK === '1'
const PLAY_MS = 120
// Clear of an iPhone's home indicator.
const PANEL_MARGIN = Platform.OS === 'web' ? 12 : 30

// '?method=filter' puts the years on the map the other way (BorderMap), and '?year=1700' opens on a year.
const query = new URLSearchParams(Platform.OS === 'web' ? window.location.search : '')
const START_METHOD: Method = query.get('method') === 'filter' ? 'filter' : 'swap'
const clampYear = (year: number) => Math.min(LAST_YEAR, Math.max(FIRST_YEAR, year))

export function App() {
  const { width, height } = useWindowDimensions()
  const [borders, setBorders] = useState<Border[] | null>(null)
  // The panel's height with its margins, measured before the map is made, so the globe is framed above it.
  const [covered, setCovered] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [year, setYear] = useState(() => clampYear(Number(query.get('year')) || START_YEAR))
  const [playing, setPlaying] = useState(false)
  const [method, setMethod] = useState(START_METHOD)
  const [names, setNames] = useState(true)
  // The spot tapped, not the territory, so the card follows whoever holds it as the years go by.
  const [spot, setSpot] = useState<LonLat | null>(null)

  useEffect(() => {
    loadBorders().then(setBorders, (reason: Error) => setError(reason.message))
  }, [])

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setYear((now) => clampYear(now + 1)), PLAY_MS)
    return () => clearInterval(timer)
  }, [playing])
  if (playing && year === LAST_YEAR) setPlaying(false)

  // The same array while nothing changes from one year to the next, so the map isn't handed the same outlines again.
  const on = useMemo(() => borders?.flatMap((border, i) => (isOn(border.properties, year) ? [i] : [])).join() ?? '', [borders, year])
  const shown = useMemo(() => (borders && on ? on.split(',').map((i) => borders[Number(i)]) : []), [borders, on])
  const changes = useMemo(() => (borders ? changesByYear(borders) : []), [borders])
  const selected = useMemo(() => (spot ? territoryAt(shown, spot) : null), [shown, spot])

  const choose = (next: number) => {
    setPlaying(false)
    setYear(clampYear(next))
  }
  // For scripts/slider-check.js, in development alone.
  useEffect(() => {
    if (__DEV__) (globalThis as { __setYear?: (next: number) => void }).__setYear = choose
  })
  const check = useSliderCheck(setYear, setMethod, setNames)
  const play = () => {
    if (year === LAST_YEAR) setYear(FIRST_YEAR)
    setPlaying(!playing)
  }

  return (
    <GestureHandlerRootView style={styles.page}>
      {borders && covered > 0 && <BorderMap borders={borders} shown={shown} year={year} method={method} names={names} selected={selected} onTap={setSpot} width={width} height={height} covered={covered} />}
      {!borders && <Text style={styles.message}>{error ?? 'Loading the borders...'}</Text>}
      {CHECKING && <Text style={styles.check}>{check.result}</Text>}
      <View style={styles.panel} onLayout={(e) => setCovered(e.nativeEvent.layout.height + 2 * PANEL_MARGIN)}>
        <View style={styles.info}>
          <View style={styles.words}>
            <Text style={styles.name} numberOfLines={1}>
              {selected ? selected.properties.n : spot ? 'Nothing mapped here' : 'Tap a place'}
            </Text>
            <Text style={styles.dates} numberOfLines={1}>
              {selected ? `${selected.properties.x ? 'Approximate borders' : 'These borders'}: ${formatDates(selected.properties)}` : `${shown.length} territories on the map`}
            </Text>
          </View>
          <Button label='Names' text='Names' on={names} onPress={() => setNames(!names)} />
        </View>
        <Timeline year={year} changes={changes} playing={playing} onYear={choose} onPlay={play} onStep={(by) => choose(year + by)} />
        {CHECKING && <Button label='Check' text='Check' onPress={check.run} />}
        {CHECKING && <Button label='Method' text={`Method: ${method}`} onPress={() => setMethod(method === 'swap' ? 'filter' : 'swap')} />}
        <Text style={styles.credit}>
          Borders:{' '}
          <Text style={styles.link} onPress={() => Linking.openURL('https://www.openhistoricalmap.org/copyright')}>
            OpenHistoricalMap
          </Text>
          , dashed ones adapted from{' '}
          <Text style={styles.link} onPress={() => Linking.openURL('https://github.com/Seshat-Global-History-Databank/cliopatria')}>
            Cliopatria
          </Text>{' '}
          (
          <Text style={styles.link} onPress={() => Linking.openURL('https://creativecommons.org/licenses/by/4.0/')}>
            CC BY 4.0
          </Text>
          ) and{' '}
          <Text style={styles.link} onPress={() => Linking.openURL('https://github.com/aourednik/historical-basemaps')}>
            historical-basemaps
          </Text>
          . Map: OpenFreeMap, © OpenMapTiles,{' '}
          <Text style={styles.link} onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}>
            © OpenStreetMap contributors
          </Text>
          .{' '}
          <Text style={styles.link} onPress={() => Linking.openURL('https://github.com/jayrdeaton/ShiftingBorders/blob/main/CREDITS.md')}>
            All credits and source code
          </Text>
        </Text>
      </View>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  check: { bottom: 330, color: '#ffffff', fontSize: 11, left: 12, position: 'absolute', right: 12 },
  credit: { color: '#aab6c2', fontSize: 11 },
  dates: { color: '#c6d0da', fontSize: 13 },
  info: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  link: { textDecorationLine: 'underline' },
  message: { color: '#ffffff', fontSize: 16, left: 0, position: 'absolute', right: 0, textAlign: 'center', top: '40%' },
  name: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  page: { backgroundColor: '#000000', flex: 1, overflow: 'hidden' },
  panel: { alignSelf: 'center', backgroundColor: 'rgba(18, 24, 31, 0.94)', borderRadius: 16, bottom: PANEL_MARGIN, gap: 8, maxWidth: 640, padding: 12, position: 'absolute', width: '96%' },
  words: { flex: 1 }
})
