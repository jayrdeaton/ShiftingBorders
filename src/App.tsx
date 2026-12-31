import { Drawer } from '@rific/drawer'
import type { LonLat } from '@rific/map/geo'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackHandler, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSelector } from 'react-redux'

import { BorderMap } from './BorderMap'
import { Details } from './Details'
import { historyOf, holderIn } from './facts'
import { MapButton } from './MapButton'
import { Providers } from './Providers'
import { reasonsOf } from './reasons'
import type { PlaySpeed } from './redux/settingsSlice'
import type { RootState } from './redux/store'
import { useGoodMoments } from './reviewPrompt'
import { changesOf, type Found, type Place, placesIn } from './search'
import { SearchPanel } from './SearchPanel'
import { SettingsDialog } from './SettingsDialog'
import { loadShore } from './shoreline'
import { quietly } from './steps'
import { extentOf, holdersOf, tapsOf } from './tapped'
import { type BorderFile, changesByYear, FIRST_YEAR, LAST_YEAR, loadBorders, loadStates, shownIn } from './territories'
import { Timeline } from './Timeline'
import type { Fit } from './useCamera'
import { useOutline } from './useOutline'

const START_YEAR = 1914
// How long Play stays on a year. From 1500 to today that's about two and a half minutes, one minute, or half of one.
const PLAY_MS: Record<PlaySpeed, number> = { slow: 300, normal: 120, fast: 60 }
// While the map is being moved it takes the years a few at a time, at the same pace, as each new one has the map make its shapes
// again and the two together are too much for a phone. It counts as moving until this long after it last did.
const MOVING_STEP_MS = 360
const STILL_MS = 250
// The least room under the timeline, where there's no home indicator.
const MIN_FOOT = 12
const MAX_DETAILS = 340
const DETAILS_SHARE = 0.4
// Over the drawer and its handle, whose own go up to 52.
const OVER_DRAWER = 53

// '?year=1700' opens on a year.
const query = new URLSearchParams(Platform.OS === 'web' ? window.location.search : '')
type Asked = { spot: LonLat; holders: number[]; countries?: ReadonlySet<number>; states?: ReadonlySet<number>; km?: number }
// The holders of a spot with the outlines of the place sought there, as the spot can be just outside a small one's. In the file's
// order, from the largest to the smallest.
const withSought = (holders: readonly number[], sought: ReadonlySet<number> = new Set()) => [...new Set([...holders, ...sought])].sort((a, b) => a - b)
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
  // When the map last moved.
  const movedAt = useRef(0)
  const noteMove = useCallback(() => {
    movedAt.current = Date.now()
  }, [])
  const [open, setOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  // The timeline's height, measured before the map is made, so the globe is framed above it.
  const [timelineHeight, setTimelineHeight] = useState(0)
  // The spot tapped and all who ever held it, so the drawer follows whoever does as the years go by. For a place opened from the
  // search, its own outlines too, which come before another's there, and its size, which the map is brought to show.
  const [asked, setAsked] = useState<Asked | null>(null)
  const [fit, setFit] = useState<Fit | null>(null)
  // The states, read once the map first gets near enough to show them.
  const [stateFile, setStateFile] = useState<BorderFile | null>(null)
  const nearing = useRef(false)
  // Whether the spot was tapped with the states showing, and whether the state there is wanted or its country.
  const [near, setNear] = useState(false)
  const [wantsState, setWantsState] = useState(false)

  useEffect(() => {
    loadBorders().then(setFile, (reason: Error) => setError(reason.message))
  }, [])
  // What a tap needs is made ready once the app has settled, a little at a time. The web's shore is a file to fetch, so there it waits
  // for the first tap.
  useEffect(() => {
    if (!file) return
    const timer = setTimeout(() => {
      quietly(tapsOf(file))
        .then(() => quietly(placesIn(file, false)))
        .then(() => (Platform.OS === 'web' ? undefined : loadShore().then(quietly)))
        .catch(() => {})
    }, 1500)
    return () => clearTimeout(timer)
  }, [file])
  useEffect(() => {
    if (!stateFile) return
    quietly(tapsOf(stateFile))
      .then(() => quietly(placesIn(stateFile, true)))
      .catch(() => {})
  }, [stateFile])

  useEffect(() => {
    if (!playing) return
    let owed = 0
    const timer = setInterval(() => {
      owed += 1
      if (Date.now() - movedAt.current < STILL_MS && owed * PLAY_MS[playSpeed] < MOVING_STEP_MS) return
      const step = owed
      owed = 0
      setYear((now) => clampYear(now + step))
    }, PLAY_MS[playSpeed])
    return () => clearInterval(timer)
  }, [playing, playSpeed])
  if (playing && year === LAST_YEAR) setPlaying(false)
  useGoodMoments({ playing, reading: open && asked !== null, year, covered: searching || settingsOpen })

  const shown = useMemo(() => (file ? shownIn(file.territories, year) : []), [file, year])
  const changes = useMemo(() => (file ? changesByYear(file.territories) : []), [file])
  const history = useMemo(() => (file && asked ? historyOf(file, asked.holders, asked.countries) : []), [file, asked])
  const country = file && asked ? holderIn(file.territories, asked.holders, year, asked.countries) : undefined
  const stateHolders = useMemo(() => (stateFile && asked && near ? withSought(holdersOf(stateFile, asked.spot), asked.states) : []), [stateFile, asked, near])
  const picked = file && country !== undefined ? file.territories[country] : undefined
  const smallest = stateFile ? holderIn(stateFile.territories, stateHolders, year, asked?.states) : undefined
  // One with the country's own name is that country, under another date or outline.
  const state = smallest !== undefined && stateFile?.territories[smallest].n === picked?.n ? undefined : smallest
  const stateHistory = useMemo(() => (stateFile ? historyOf(stateFile, stateHolders, asked?.states) : []), [stateFile, stateHolders, asked])
  const inState = stateFile !== null && state !== undefined && (wantsState || country === undefined)
  const shownStates = useMemo(() => (inState ? shownIn(stateFile.territories, year) : []), [inState, stateFile, year])
  const outline = useOutline(inState ? stateFile : file, inState ? state : country, inState ? shownStates : shown, asked)
  const spotAsked = asked?.spot
  // Asked for only when it's needed, as it takes too long to be done with each tap or year.
  const extent = useCallback(() => {
    if (!spotAsked) return null
    if (inState) return extentOf(stateFile, state, spotAsked)
    return file && country !== undefined ? extentOf(file, country, spotAsked) : null
  }, [spotAsked, inState, stateFile, state, file, country])
  // Goes up each time a place is picked with a part of it out of sight, which the fit button pulses for.
  const [hidden, setHidden] = useState(0)
  const noteHidden = useCallback(() => setHidden((count) => count + 1), [])
  const pickedName = inState ? stateFile.territories[state].n : picked?.n

  // The years the picked land changed, for the timeline and its buttons.
  const own = useMemo(() => {
    if (!asked || !file) return null
    return inState ? changesOf(stateFile, true, stateHistory) : changesOf(file, false, history)
  }, [asked, file, inState, stateFile, stateHistory, history])

  const reasons = useMemo(() => {
    if (!own || !file) return []
    return inState ? reasonsOf(stateFile, true, stateHistory, own) : reasonsOf(file, false, history, own)
  }, [own, file, inState, stateFile, stateHistory, history])
  // Of the last change up to now, whether or not it has one.
  const changedAt = own?.findLast((when) => when <= year)
  const reason = reasons.find(({ at }) => at === changedAt)

  // How far the drawer is from open, which the facts fade by.
  const offset = useSharedValue(height)
  // The fit button rides on the drawer's top edge.
  const riding = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }))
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
  // A tap picks out its place at once, and the drawer and the map only follow once it's not the first of a double tap, which puts
  // back what was asked before.
  const touched = useRef<{ look: Asked | null; before: { asked: Asked | null; near: boolean; wantsState: boolean } } | null>(null)
  // What was asked before, while a tap waits.
  const [waiting, setWaiting] = useState<{ asked: Asked | null } | null>(null)
  const touch = useCallback(
    (spot: LonLat | null, isNear: boolean) => {
      if (!file) return
      const holders = spot ? holdersOf(file, spot) : []
      const look = spot && holders.length > 0 ? { spot, holders } : null
      touched.current = { look, before: { asked, near, wantsState } }
      if (!look) return
      setWaiting({ asked })
      setAsked(look)
      setNear(isNear)
      setWantsState(isNear)
    },
    [file, asked, near, wantsState]
  )
  const settle = useCallback(() => {
    const last = touched.current
    touched.current = null
    setWaiting(null)
    if (!last) return
    // The open sea.
    if (!last.look) return close()
    setOpen(true)
  }, [close])
  const untouch = useCallback(() => {
    const last = touched.current
    touched.current = null
    setWaiting(null)
    if (!last?.look) return
    setAsked(last.before.asked)
    setNear(last.before.near)
    setWantsState(last.before.wantsState)
  }, [])
  const ask = useCallback(
    (spot: LonLat, isNear: boolean) => {
      if (!file) return
      const holders = holdersOf(file, spot)
      // The open sea.
      if (holders.length === 0) return close()
      setAsked({ spot, holders })
      setNear(isNear)
      setWantsState(isNear)
      setOpen(true)
    },
    [file, close]
  )
  const readStates = useCallback(() => {
    if (nearing.current) return
    nearing.current = true
    // Without them the countries still work, and the next time the map gets near they're asked for again.
    loadStates().then(setStateFile, () => (nearing.current = false))
  }, [])
  const openSearch = useCallback(() => {
    setPlaying(false)
    close()
    readStates()
    setSearching(true)
  }, [close, readStates])
  const openSettings = useCallback(() => setSettingsOpen(true), [])
  // The place picked out, or with none the whole world.
  const fitMap = useCallback(() => {
    const to = extent()
    setFit({ box: to?.box ?? null, whole: to?.whole ?? null })
  }, [extent])
  const underTop = useMemo(() => ({ top: insets.top + 4 }), [insets.top])
  const [searchPlace, settingsPlace] = useMemo(() => [StyleSheet.compose(styles.search, underTop), StyleSheet.compose(styles.settings, underTop)], [underTop])
  const closeSearch = useCallback(() => setSearching(false), [])
  const find = useCallback(
    ({ isState, members }: Place, found: Found) => {
      const from = isState ? stateFile : file
      if (!file || !from) return
      const { at, km = 0 } = from.territories[found.index]
      const sought = new Set(members)
      // A new spot each time, so that finding the same place again brings the map back to it.
      const spot: LonLat = [at[0], at[1]]
      const holders = holdersOf(file, spot)
      setAsked(isState ? { spot, holders, states: sought, km } : { spot, holders: withSought(holders, sought), countries: sought, km })
      setNear(isState)
      setWantsState(isState)
      setYear(found.year)
      setOpen(true)
      setSearching(false)
    },
    [file, stateFile]
  )
  const choose = (next: number) => {
    setPlaying(false)
    setYear(clampYear(next))
  }
  const play = () => {
    if (year === LAST_YEAR) setYear(FIRST_YEAR)
    setPlaying(!playing)
  }

  // What the map keeps in sight.
  const settled = waiting ? waiting.asked : asked
  const foot = Math.max(MIN_FOOT, insets.bottom)
  const peek = timelineHeight + foot
  const detailsHeight = Math.round(Math.min(MAX_DETAILS, height * DETAILS_SHARE))
  const covered = open ? timelineHeight + detailsHeight + foot : peek

  return (
    <View style={styles.page}>
      {file && timelineHeight > 0 && <BorderMap key={mapView} territories={file.territories} year={year} names={names} ground={mapColor} projection={mapView === 'flat' ? 'mercator' : 'globe'} selected={inState ? undefined : country} outline={outline} selectedState={inState ? state : undefined} spot={settled?.spot ?? null} spotKm={settled?.km} spotIsState={settled?.states !== undefined} fit={fit} extent={extent} onHidden={noteHidden} onTouch={touch} onTap={settle} onUntouch={untouch} onNear={readStates} onMove={noteMove} width={width} height={height} covered={covered} />}
      {!file && <Text style={styles.message}>{error ?? 'Loading the borders...'}</Text>}
      {file && <MapButton icon='magnify' onPress={openSearch} accessibilityLabel='Search' style={searchPlace} />}
      <MapButton icon='cog' onPress={openSettings} accessibilityLabel='Settings' style={settingsPlace} />
      <Drawer side='bottom' open={open} onOpen={() => setOpen(true)} onClose={close} peek={Math.max(peek, 1)} pressToToggle='handle' contentDrag='peek' contentSize height={360} backdropOpacity={0} blockingBackdrop={false} translateOffset={offset}>
        <View style={styles.sheet}>
          <View style={styles.timeline} onLayout={(e) => setTimelineHeight(e.nativeEvent.layout.height)}>
            <Timeline year={year} caption={file ? (pickedName ?? `${shown.length} states and peoples`) : ''} captionIcon={pickedName === undefined ? 'earth' : 'map-marker'} changes={changes} own={own} playing={playing} onYear={choose} onPlay={play} />
          </View>
          {file && (
            <Details
              file={inState ? stateFile : file}
              year={year}
              shown={shown}
              selected={inState ? state : country}
              isState={inState}
              // The country a state is in, or the state in the country that was tapped.
              other={state === undefined || country === undefined ? undefined : inState ? picked?.n : stateFile?.territories[state].n}
              onOther={() => setWantsState(!inState)}
              asked={asked !== null}
              history={inState ? stateHistory : history}
              reasons={reasons}
              reason={reason}
              unit={areaUnit}
              height={detailsHeight}
              offset={offset}
              onYear={choose}
              onPick={(i) => ask(file.territories[i].at, false)}
            />
          )}
          <View style={{ height: foot }} />
        </View>
      </Drawer>
      {/* Over the drawer, whose handle takes the presses all along its top edge. */}
      {file && timelineHeight > 0 && !searching && (
        <Animated.View style={[styles.fit, { bottom: timelineHeight + detailsHeight + foot + 8 }, riding]} pointerEvents='box-none'>
          <MapButton icon='fit-to-screen-outline' onPress={fitMap} pulse={hidden} accessibilityLabel='Zoom to fit' />
        </Animated.View>
      )}
      {searching && file && <SearchPanel file={file} stateFile={stateFile} year={year} top={insets.top + 8} height={height} onFind={find} onClose={closeSearch} />}
      <SettingsDialog visible={settingsOpen} onDismiss={() => setSettingsOpen(false)} shown={{ year, territory: inState ? stateFile.territories[state] : picked, reason }} />
    </View>
  )
}

const styles = StyleSheet.create({
  fit: { position: 'absolute', right: 8, zIndex: OVER_DRAWER },
  message: { color: '#ffffff', fontSize: 16, left: 0, position: 'absolute', right: 0, textAlign: 'center', top: '40%' },
  page: { backgroundColor: '#000000', flex: 1, overflow: 'hidden' },
  search: { position: 'absolute', right: 8 },
  settings: { left: 8, position: 'absolute' },
  sheet: { alignSelf: 'center', maxWidth: 720, paddingHorizontal: 16, width: '100%' },
  timeline: { paddingBottom: 4, paddingTop: 8 }
})
