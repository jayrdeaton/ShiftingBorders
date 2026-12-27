import { type LonLat, type MapCamera, panCamera, type PinchBase, pinchBase, pinchCamera, unprojectFromScreen, useMapGlide, useWheel, worldCamera, zoomAround } from '@tastic/map'
import { boundsCenter, boundsInView, fitCamera, flightMs, lerpCamera, mapLibreZoom, type MapProjection, type MercatorBounds, mercatorX, mercatorY, projectToScreen, TILE_SIZE } from '@tastic/map/geo'
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import type { View } from 'react-native'
import { Gesture } from 'react-native-gesture-handler'
import { cancelAnimation, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import type { Extent } from './tapped'

const PIXELS_PER_ZOOM = 300
// The nearest the map comes, about 75 miles across a phone: the outlines are good to about 5 km, and further in the screen can be all
// one color.
const NEAREST_ZOOM = 8
const START_LON_LAT: LonLat = [15, 35]
const MOVE_MS = 350
// A double tap brings the map one zoom nearer, twice as large. The second tap must come this soon after the first, and a single one waits
// as long to be sure it's alone. Its place is picked out meanwhile (onTouch).
const DOUBLE_TAP_ZOOM = 1
const DOUBLE_TAP_MS = 250
// The second tap's own touch can come just after the double tap it makes.
const QUIET_MS = 100
const clock = () => {
  'worklet'
  return Date.now()
}
const ZOOM_MS = 300
// How close to the drawer or the screen's edge a spot may be before the map turns to it.
const CLEAR = 40
// How far in the map draws the states inside the countries, in MapLibre's zoom.
export const STATES_ZOOM = 3.5
// How much of the screen clear of the drawer a place found by its name takes, and the nearest the map comes, as the outlines are rough.
const FOUND_FILL = 0.55
const FOUND_ZOOM = 6
// How much of the screen clear of the drawer the fit button's place takes.
const FIT_FILL = 0.75
// How far off the globe a tap still counts as on its edge.
const EDGE_SLOP = 8
const KM_PER_DEGREE = 111.2
// How often a moving map says so.
const MOVE_NOTICE_MS = 100

// How often the map is looked at again while it's on its way to a new spot.
const SETTLE_MS = 100

// What the fit button brings the map to: a place's box, or without one the whole world. If the map is still where that brought it, then
// the box about every part of the place (`whole`), when there's more of it. A new one each press.
export type Fit = { box: MercatorBounds | null; whole: MercatorBounds | null }

// The camera with its middle in the part of the screen clear of the drawer. A flat one has no offset of its own (its taps would be
// read as if it weren't there), so its middle is moved.
const clearOf = (view: MapCamera, foot: number, height: number) => (view.projection === 'globe' ? { ...view, offset: { x: 0, y: -foot / 2 } } : { ...panCamera(view, 0, -foot / 2, height), offset: { x: 0, y: 0 } })

type Options = { layer: RefObject<View | null>; width: number; height: number; covered: number; projection: MapProjection; spot: LonLat | null; spotKm: number | undefined; spotIsState: boolean; isState: boolean; fit: Fit | null; extent: () => Extent | null; onHidden: () => void; onTouch: (at: LonLat | null, near: boolean) => void; onTap: () => void; onUntouch: () => void; onNear: () => void; onMove: () => void }

// The map's camera, which sits clear of the drawer (`covered` points at the foot of the screen): a drag pans and glides, a pinch, the
// wheel or a double tap zooms, and a tap is handed on as a place, or none for the space round the globe, with whether the states
// were showing. `onHidden` is called if some of a newly picked place (`extent`) is out of sight once the map is still. `onNear` is called as they come into sight, and `onMove` over and over while the map moves, whatever moves it.
export function useCamera({ layer, width, height, covered, projection, spot, spotKm, spotIsState, isState, fit, extent, onHidden, onTouch, onTap, onUntouch, onNear, onMove }: Options) {
  const isGlobe = projection === 'globe'
  const [startCamera] = useState<MapCamera>(() => clearOf({ ...worldCamera(width, isGlobe ? height - covered : height, projection), center: START_LON_LAT }, covered, height))
  const camera = useSharedValue(startCamera)
  const from = useSharedValue(startCamera)
  const base = useSharedValue<PinchBase | null>(null)
  const { glide, stop: stopGlide } = useMapGlide(camera)
  useAnimatedReaction(
    () => mapLibreZoom(camera.value) >= STATES_ZOOM,
    (near, was) => {
      if (near && !was) scheduleOnRN(onNear)
    }
  )
  const noticed = useSharedValue(0)
  useAnimatedReaction(
    () => camera.value,
    (_, was) => {
      const now = Date.now()
      if (!was || now - noticed.get() < MOVE_NOTICE_MS) return
      noticed.set(now)
      scheduleOnRN(onMove)
    }
  )

  // The map moves with the drawer, and turns to the spot if it would be under it.
  const move = useSharedValue<{ from: MapCamera; to: MapCamera } | null>(null)
  const moved = useSharedValue(0)
  useAnimatedReaction(
    () => moved.value,
    (share) => {
      const now = move.get()
      if (now) camera.set(share === 1 ? now.to : { ...lerpCamera(now.from, now.to, share), offset: { x: 0, y: now.from.offset!.y + (now.to.offset!.y - now.from.offset!.y) * share } })
    }
  )
  // A double tap's zoom, on the place under the finger.
  const zoomIn = useSharedValue<{ from: MapCamera; at: LonLat; x: number; y: number } | null>(null)
  const zoomed = useSharedValue(0)
  useAnimatedReaction(
    () => zoomed.value,
    (share) => {
      const now = zoomIn.get()
      if (now) camera.set(zoomAround(now.at, now.x, now.y, Math.min(NEAREST_ZOOM, now.from.zoom + share * DOUBLE_TAP_ZOOM), width, height, undefined, now.from))
    }
  )
  const stop = () => {
    'worklet'
    stopGlide()
    // The rest of the drawer's move at once, or the map would stay half under it.
    const now = move.get()
    if (now) camera.set({ ...camera.get(), offset: now.to.offset })
    cancelAnimation(moved)
    move.set(null)
    zoomIn.set(null)
    cancelAnimation(zoomed)
  }
  const fly = useCallback(
    (now: MapCamera, to: MapCamera & { offset: { x: number; y: number } }, ms: number) => {
      stopGlide()
      zoomIn.set(null)
      moved.set(0)
      move.set({ from: { ...now, offset: now.offset ?? { x: 0, y: 0 } }, to })
      moved.set(withTiming(1, { duration: ms }))
    },
    [move, moved, zoomIn, stopGlide]
  )
  const last = useRef({ covered, spot })
  useEffect(() => {
    if (last.current.covered === covered && last.current.spot === spot) return
    const isNewSpot = last.current.spot !== spot
    const risen = covered - last.current.covered
    last.current = { covered, spot }
    const now = camera.get()
    // From where a move still going would have ended.
    let to = isGlobe ? clearOf(now, covered, height) : clearOf(move.get()?.to ?? now, risen, height)
    if (spot && isNewSpot && spotKm !== undefined) {
      // In MapLibre's zoom, by which the states are drawn. The globe's own is the same at the equator and further in toward the poles.
      const cos = Math.cos((spot[1] * Math.PI) / 180)
      const across = Math.max(1, Math.sqrt(spotKm)) / KM_PER_DEGREE
      const fit = Math.log2((Math.min(width, height - covered) * FOUND_FILL * 360 * cos) / TILE_SIZE / across)
      const zoom = Math.min(FOUND_ZOOM, spotIsState ? Math.max(STATES_ZOOM + 0.5, fit) : fit)
      to = clearOf({ ...now, center: spot, zoom: Math.max(startCamera.zoom, isGlobe ? zoom - Math.log2(cos) : zoom) }, covered, height)
    } else if (spot) {
      const { x, y } = projectToScreen({ ...to, width, height }, spot[0], spot[1])
      if (x < CLEAR || x > width - CLEAR || y < CLEAR || y > height - covered - CLEAR) to = clearOf({ ...to, center: spot }, covered, height)
    }
    if (to.offset.y === now.offset?.y && to.center === now.center && to.zoom === now.zoom) return
    fly(now, to, isNewSpot && spotKm !== undefined ? flightMs(now, to, width) : MOVE_MS)
  }, [covered, spot, spotKm, spotIsState, projection, startCamera, width, height, camera, isGlobe, move, fly])

  const fitted = useRef(fit)
  useEffect(() => {
    if (!fit || fitted.current === fit) return
    fitted.current = fit
    const now = camera.get()
    // The whole globe stays turned as it is.
    const world = isGlobe ? { ...now, zoom: worldCamera(width, height - covered, projection).zoom } : clearOf(worldCamera(width, height, projection), covered, height)
    const viewOf = (box: MercatorBounds | null) => {
      const view = box ? fitCamera(box, width, height, FIT_FILL, { top: 0, right: 0, bottom: covered, left: 0 }, projection) : world
      // Held to the limit about the place's middle, as the flat map's own is behind the drawer.
      const held = view.zoom > NEAREST_ZOOM && box ? zoomAround(boundsCenter(box), width / 2, (height - covered) / 2, NEAREST_ZOOM, width, height, undefined, view) : view
      return { ...held, offset: { x: 0, y: isGlobe ? -covered / 2 : 0 } }
    }
    const near = viewOf(fit.box)
    // Where the map last went, which a finger on it since then has cleared.
    const at = move.get()?.to
    const isThere = at?.zoom === near.zoom && at.center[0] === near.center[0] && at.center[1] === near.center[1]
    const to = fit.whole && isThere ? viewOf(fit.whole) : near
    fly(now, to, flightMs(now, to, width))
  }, [fit, covered, projection, isGlobe, width, height, camera, move, fly])

  const extentNow = useRef(extent)
  useEffect(() => {
    extentNow.current = extent
  }, [extent])
  // Not as the borders change with the years, nor as the map is moved.
  useEffect(() => {
    if (!spot) return
    const look = () => {
      if (move.get() && moved.get() < 1) {
        timer = setTimeout(look, SETTLE_MS)
        return
      }
      const frame = { ...camera.get(), width, height }
      const isSeen = ([lon, lat]: LonLat) => {
        const [x, y] = [mercatorX(lon), mercatorY(lat)]
        return boundsInView({ minX: x, maxX: x, minY: y, maxY: y }, frame, { top: 0, right: 0, bottom: covered, left: 0 })
      }
      if (extentNow.current()?.ends.some((end) => !isSeen(end))) onHidden()
    }
    let timer = setTimeout(look, MOVE_MS + SETTLE_MS)
    return () => clearTimeout(timer)
  }, [spot, isState, covered, width, height, camera, move, moved, onHidden])

  const isWaiting = useSharedValue(false)
  const quietUntil = useSharedValue(0)
  const pan = Gesture.Pan()
    .maxPointers(1)
    .onBegin(() => stopGlide())
    .onStart(() => {
      stop()
      from.set(camera.get())
    })
    .onUpdate((e) => camera.set(panCamera(from.get(), e.translationX, e.translationY, height)))
    .onEnd((e) => glide(from.get(), e.translationX, e.translationY, e.velocityX, e.velocityY, height))
  const pinch = Gesture.Pinch()
    .onStart((e) => {
      stop()
      base.set(pinchBase(camera.get(), width, height, e.focalX, e.focalY, e.scale, e.numberOfPointers))
    })
    .onUpdate((e) => {
      const start = base.get()
      if (!start || start.pointers !== e.numberOfPointers) base.set(pinchBase(camera.get(), width, height, e.focalX, e.focalY, e.scale, e.numberOfPointers))
      else camera.set(pinchCamera(start, e.focalX, e.focalY, Math.min(e.scale, start.scale * 2 ** (NEAREST_ZOOM - start.zoom)), width, height))
    })
  // A tap as soon as the finger lifts, which is then either one alone (onTap) or the first of two, or of a drag (onUntouch).
  const touch = Gesture.Tap().onEnd((e, success) => {
    if (!success || isWaiting.get() || clock() < quietUntil.get()) return
    isWaiting.set(true)
    const frame = { ...camera.get(), width, height }
    const at = unprojectFromScreen(frame, e.x, e.y)
    // Off the globe that's the nearest place on its edge.
    const back = projectToScreen(frame, at[0], at[1])
    const isOff = isGlobe && Math.hypot(back.x - e.x, back.y - e.y) > EDGE_SLOP
    scheduleOnRN(onTouch, isOff ? null : at, mapLibreZoom(frame) >= STATES_ZOOM)
  })
  const tap = Gesture.Tap().onFinalize((_, success) => {
    if (!isWaiting.get()) return
    isWaiting.set(false)
    if (success) return scheduleOnRN(onTap)
    quietUntil.set(clock() + QUIET_MS)
    scheduleOnRN(onUntouch)
  })

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(DOUBLE_TAP_MS)
    .onEnd((e, success) => {
      if (!success) return
      stop()
      const view = camera.get()
      zoomed.set(0)
      zoomIn.set({ from: view, at: unprojectFromScreen({ ...view, width, height }, e.x, e.y), x: e.x, y: e.y })
      zoomed.set(withTiming(1, { duration: ZOOM_MS }))
    })

  useWheel(layer, (x, y, pixels) => {
    stop()
    const view = camera.get()
    camera.set(zoomAround(unprojectFromScreen({ ...view, width, height }, x, y), x, y, Math.min(NEAREST_ZOOM, view.zoom - pixels / PIXELS_PER_ZOOM), width, height, undefined, view))
  })

  return { camera, startCamera, gesture: Gesture.Simultaneous(touch, Gesture.Race(Gesture.Exclusive(doubleTap, tap), Gesture.Simultaneous(pan, pinch))) }
}
