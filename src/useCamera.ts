import { type MapCamera, panCamera, type PinchBase, pinchBase, pinchCamera, unprojectFromScreen, useMapGlide, useWheel, worldCamera, zoomAround } from '@tastic/map'
import { type RefObject, useState } from 'react'
import type { View } from 'react-native'
import { Gesture } from 'react-native-gesture-handler'
import { useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

const PIXELS_PER_ZOOM = 300
const START_LON_LAT: [number, number] = [15, 35]

// The globe's camera, which sits clear of the panel (`covered` points at the foot of the screen): a drag pans and glides, a pinch or the wheel zooms, and a tap is handed on as a place.
export function useCamera(layer: RefObject<View | null>, width: number, height: number, covered: number, onTap: (lon: number, lat: number) => void) {
  const [startCamera] = useState<MapCamera>(() => ({ ...worldCamera(width, height - covered, 'globe'), center: START_LON_LAT, offset: { x: 0, y: -covered / 2 } }))
  const camera = useSharedValue(startCamera)
  const from = useSharedValue(startCamera)
  const base = useSharedValue<PinchBase | null>(null)
  const { glide, stop } = useMapGlide(camera)

  const pan = Gesture.Pan()
    .maxPointers(1)
    .onBegin(() => stop())
    .onStart(() => from.set(camera.get()))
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
    if (!success) return
    const [lon, lat] = unprojectFromScreen({ ...camera.get(), width, height }, e.x, e.y)
    scheduleOnRN(onTap, lon, lat)
  })

  useWheel(layer, (x, y, pixels) => {
    stop()
    const view = camera.get()
    camera.set(zoomAround(unprojectFromScreen({ ...view, width, height }, x, y), x, y, view.zoom - pixels / PIXELS_PER_ZOOM, width, height, undefined, view))
  })

  return { camera, startCamera, gesture: Gesture.Race(tap, Gesture.Simultaneous(pan, pinch)) }
}
