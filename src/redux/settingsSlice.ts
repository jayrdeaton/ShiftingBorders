import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { GroundName } from '@tastic/map'

import type { AreaUnit } from '../facts'

const MILES_REGIONS = new Set(['US', 'LR', 'MM'])
const localAreaUnit = (): AreaUnit => (MILES_REGIONS.has(Intl.NumberFormat().resolvedOptions().locale.split('-').at(-1) ?? '') ? 'mi' : 'km')

export type MapView = 'globe' | 'flat'
export type PlaySpeed = 'slow' | 'normal' | 'fast'
export type SettingsState = {
  areaUnit: AreaUnit
  mapColor: GroundName
  mapView: MapView
  names: boolean
  playSpeed: PlaySpeed
  // Haptics (@rific/feedback-press).
  vibrate: boolean
}

const initialState: SettingsState = { areaUnit: localAreaUnit(), mapColor: 'vivid', mapView: 'globe', names: true, playSpeed: 'normal', vibrate: true }

const slice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    change: (state, action: PayloadAction<Partial<SettingsState>>) => ({ ...state, ...action.payload })
  }
})

export const settingsActions = slice.actions
export default slice.reducer
