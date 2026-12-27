import { type LonLat, type MapCamera, panCamera, type PinchBase, pinchBase, pinchCamera, unprojectFromScreen, useMapGlide, useWheel, worldCamera, zoomAround } from '@tastic/map'
import { flightMs, lerpCamera, mapLibreZoom, type MapProjection, projectToScreen, TILE_SIZE } from '@tastic/map/geo'
import { type RefObject, useEffect, useRef, useState } from 'react'
import type { View } from 'react-native'
import { Gesture } from 'react-native-gesture-handler'
import { cancelAnimation, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

const PIXELS_PER_ZOOM = 300
const START_LON_LAT: LonLat = [15, 35]
const MOVE_MS = 350
// How close to the drawer or the screen's edge a spot may be before the map turns to it.
const CLEAR = 40
// How far in the map draws the states inside the countries, in MapLibre's zoom.
export const STATES_ZOOM = 3.5
// How much of the screen clear of the drawer a place found by its name takes, and the nearest the map comes, as the outlines are rough.
const FOUND_FILL = 0.55
const FOUND_ZOOM = 6
const KM_PER_DEGREE = 111.2
// How often a moving map says so.
const MOVE_NOTICE_MS = 100

type Options = { layer: RefObject<View | null>; width: number; height: number; covered: number; projection: MapProjection; spot: LonLat | null; spotKm: number | undefined; spotIsState: boolean; onTap: (at: LonLat, near: boolean) => void; onNear: () => void; onMove: () => void }

// The map's camera, which sits clear of the drawer (`covered` points at the foot of the screen): a drag pans and glides, a pinch or
// the wheel zooms, and a tap is handed on as a place, with whether the states
// were showing. `onNear` is called as they come into sight, and `onMove` over and over while the map moves, whatever moves it.
export function useCamera({ layer, width, height, covered, projection, spot, spotKm, spotIsState, onTap, onNear, onMove }: Options) {
  const offsetOf = (foot: number) => ({ x: 0, y: -foot / 2 })
  const [startCamera] = useState<MapCamera>(() => ({ ...worldCamera(width, projection === 'globe' ? height - covered : height, projection), center: START_LON_LAT, offset: offsetOf(covered) }))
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
  const stop = () => {
    'worklet'
    stopGlide()
    // The rest of the drawer's move at once, or the map would stay half under it.
    const now = move.get()
    if (now) camera.set({ ...camera.get(), offset: now.to.offset })
    cancelAnimation(moved)
    move.set(null)
  }
  const last = useRef({ covered, spot })
  useEffect(() => {
    if (last.current.covered === covered && last.current.spot === spot) return
    const isNewSpot = last.current.spot !== spot
    last.current = { covered, spot }
    const now = camera.get()
    const to = { ...now, offset: { x: 0, y: -covered / 2 } }
    if (spot && isNewSpot && spotKm !== undefined) {
      to.center = spot
      // In MapLibre's zoom, by which the states are drawn. The globe's own is the same at the equator and further in toward the poles.
      const cos = Math.cos((spot[1] * Math.PI) / 180)
      const across = Math.max(1, Math.sqrt(spotKm)) / KM_PER_DEGREE
      const fit = Math.log2((Math.min(width, height - covered) * FOUND_FILL * 360 * cos) / TILE_SIZE / across)
      const zoom = Math.min(FOUND_ZOOM, spotIsState ? Math.max(STATES_ZOOM + 0.5, fit) : fit)
      to.zoom = Math.max(startCamera.zoom, projection === 'globe' ? zoom - Math.log2(cos) : zoom)
    } else if (spot) {
      const { x, y } = projectToScreen({ ...to, width, height }, spot[0], spot[1])
      if (x < CLEAR || x > width - CLEAR || y < CLEAR || y > height - covered - CLEAR) to.center = spot
    }
    if (to.offset.y === now.offset?.y && to.center === now.center && to.zoom === now.zoom) return
    stopGlide()
    moved.set(0)
    move.set({ from: { ...now, offset: now.offset ?? { x: 0, y: 0 } }, to })
    moved.set(withTiming(1, { duration: isNewSpot && spotKm !== undefined ? flightMs(now, to, width) : MOVE_MS }))
  }, [covered, spot, spotKm, spotIsState, projection, startCamera, width, height, camera, move, moved, stopGlide])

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
      else camera.set(pinchCamera(start, e.focalX, e.focalY, e.scale, width, height))
    })
  const tap = Gesture.Tap().onEnd((e, success) => {
    if (success) scheduleOnRN(onTap, unprojectFromScreen({ ...camera.get(), width, height }, e.x, e.y), mapLibreZoom(camera.get()) >= STATES_ZOOM)
  })

  useWheel(layer, (x, y, pixels) => {
    stop()
    const view = camera.get()
    camera.set(zoomAround(unprojectFromScreen({ ...view, width, height }, x, y), x, y, view.zoom - pixels / PIXELS_PER_ZOOM, width, height, undefined, view))
  })

  return { camera, startCamera, gesture: Gesture.Race(tap, Gesture.Simultaneous(pan, pinch)) }
}
