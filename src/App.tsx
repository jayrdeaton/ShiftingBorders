import { Drawer } from '@rific/drawer'
import type { LonLat } from '@tastic/map/geo'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BackHandler, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSelector } from 'react-redux'

import { BorderMap } from './BorderMap'
import { Details } from './Details'
import { historyOf, holderIn } from './facts'
import { MapButton } from './MapButton'
import { Providers } from './Providers'
import type { PlaySpeed } from './redux/settingsSlice'
import type { RootState } from './redux/store'
import { SettingsDialog } from './SettingsDialog'
import { holdersOf, readyTaps } from './tapped'
import { type BorderFile, changesByYear, FIRST_YEAR, isOn, LAST_YEAR, loadBorders } from './territories'
import { Timeline } from './Timeline'

const START_YEAR = 1914
// How long Play stays on a year. From 1500 to today that's about two and a half minutes, one minute, or half of one.
const PLAY_MS: Record<PlaySpeed, number> = { slow: 300, normal: 120, fast: 60 }
// The least room under the timeline, where there's no home indicator.
const MIN_FOOT = 12
const MAX_DETAILS = 340
const DETAILS_SHARE = 0.4

// '?year=1700' opens on a year.
const query = new URLSearchParams(Platform.OS === 'web' ? window.location.search : '')
const clampYear = (year: number) => Math.min(LAST_YEAR, Math.max(FIRST_YEAR, year))

export function App() {
  return (
    <Providers>
      <Home />
    </Providers>
  )
}

function Home() {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const { areaUnit, mapColor, mapView, names, playSpeed } = useSelector((state: RootState) => state.settings)
  const [file, setFile] = useState<BorderFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [year, setYear] = useState(() => clampYear(Number(query.get('year')) || START_YEAR))
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // The timeline's height, measured before the map is made, so the globe is framed above it.
  const [timelineHeight, setTimelineHeight] = useState(0)
  // The spot tapped and all who ever held it, so the drawer follows whoever does as the years go by.
  const [asked, setAsked] = useState<{ spot: LonLat; holders: number[] } | null>(null)

  useEffect(() => {
    loadBorders().then(setFile, (reason: Error) => setError(reason.message))
  }, [])
  // The borders are unpacked for the first tap once the app has settled.
  useEffect(() => {
    if (!file) return
    const timer = setTimeout(() => readyTaps(file), 1500)
    return () => clearTimeout(timer)
  }, [file])

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setYear((now) => clampYear(now + 1)), PLAY_MS[playSpeed])
    return () => clearInterval(timer)
  }, [playing, playSpeed])
  if (playing && year === LAST_YEAR) setPlaying(false)

  const shown = useMemo(() => file?.territories.flatMap((one, i) => (isOn(one, year) ? [i] : [])) ?? [], [file, year])
  const changes = useMemo(() => (file ? changesByYear(file.territories) : []), [file])
  const history = useMemo(() => (file && asked ? historyOf(file, asked.holders) : []), [file, asked])
  const selected = file && asked ? holderIn(file.territories, asked.holders, year) : undefined

  // How far the drawer is from open, which the facts fade by.
  const offset = useSharedValue(height)
  const close = useCallback(() => {
    setOpen(false)
    setAsked(null)
  }, [])
  // Android's Back closes the drawer before it leaves the app.
  useEffect(() => {
    if (!open || Platform.OS !== 'android') return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => back.remove()
  }, [open, close])
  const ask = useCallback(
    (spot: LonLat) => {
      if (!file) return
      const holders = holdersOf(file, spot)
      // The open sea.
      if (holders.length === 0) return close()
      setAsked({ spot, holders })
      setOpen(true)
    },
    [file, close]
  )
  const choose = (next: number) => {
    setPlaying(false)
    setYear(clampYear(next))
  }
  const play = () => {
    if (year === LAST_YEAR) setYear(FIRST_YEAR)
    setPlaying(!playing)
  }

  const foot = Math.max(MIN_FOOT, insets.bottom)
  const peek = timelineHeight + foot
  const detailsHeight = Math.round(Math.min(MAX_DETAILS, height * DETAILS_SHARE))
  const covered = open ? timelineHeight + detailsHeight + foot : peek

  return (
    <View style={styles.page}>
      {file && timelineHeight > 0 && <BorderMap key={mapView} territories={file.territories} year={year} names={names} ground={mapColor} projection={mapView === 'flat' ? 'mercator' : 'globe'} selected={selected} spot={asked?.spot ?? null} onTap={ask} width={width} height={height} covered={covered} />}
      {!file && <Text style={styles.message}>{error ?? 'Loading the borders...'}</Text>}
      <MapButton icon='cog' onPress={() => setSettingsOpen(true)} accessibilityLabel='Settings' style={[styles.settings, { top: insets.top + 4 }]} />
      <Drawer side='bottom' open={open} onOpen={() => setOpen(true)} onClose={close} peek={Math.max(peek, 1)} pressToToggle='handle' contentDrag='peek' contentSize height={360} backdropOpacity={0} blockingBackdrop={false} translateOffset={offset}>
        <View style={styles.sheet}>
          <View style={styles.timeline} onLayout={(e) => setTimelineHeight(e.nativeEvent.layout.height)}>
            <Timeline year={year} caption={file ? (selected === undefined ? `${shown.length} states and peoples` : file.territories[selected].n) : ''} captionIcon={selected === undefined ? 'earth' : 'map-marker'} changes={changes} playing={playing} onYear={choose} onPlay={play} />
          </View>
          {file && <Details file={file} year={year} shown={shown} selected={selected} asked={asked !== null} history={history} unit={areaUnit} height={detailsHeight} offset={offset} onYear={choose} onPick={(i) => ask(file.territories[i].at)} />}
          <View style={{ height: foot }} />
        </View>
      </Drawer>
      <SettingsDialog visible={settingsOpen} onDismiss={() => setSettingsOpen(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  message: { color: '#ffffff', fontSize: 16, left: 0, position: 'absolute', right: 0, textAlign: 'center', top: '40%' },
  page: { backgroundColor: '#000000', flex: 1, overflow: 'hidden' },
  settings: { position: 'absolute', right: 8 },
  sheet: { alignSelf: 'center', maxWidth: 720, paddingHorizontal: 16, width: '100%' },
  timeline: { paddingBottom: 4, paddingTop: 8 }
})
