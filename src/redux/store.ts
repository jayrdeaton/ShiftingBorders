import AsyncStorage from '@react-native-async-storage/async-storage'
import { combineReducers, configureStore } from '@reduxjs/toolkit'
import { createThemeReducer } from '@rific/auto-paper'
import { FLUSH, PAUSE, PERSIST, persistReducer, persistStore, PURGE, REGISTER, REHYDRATE } from 'redux-persist'
import autoMergeLevel2 from 'redux-persist/lib/stateReconciler/autoMergeLevel2'

import { PALETTE } from '../palette'
import settings from './settingsSlice'

// Only the appearance is kept of the theme: its colors are the app's (palette.ts).
const rootReducer = combineReducers({
  settings,
  theme: persistReducer({ key: 'theme', storage: AsyncStorage, whitelist: ['appearance'] }, createThemeReducer({ color: PALETTE }))
})

// autoMergeLevel2, so a setting added later still gets its default where settings were stored before it.
const reducer = persistReducer<ReturnType<typeof rootReducer>>({ key: 'root', storage: AsyncStorage, blacklist: ['theme'], stateReconciler: autoMergeLevel2 }, rootReducer)

export const store = configureStore({
  reducer,
  middleware: (getDefaultMiddleware) => getDefaultMiddleware({ immutableCheck: false, serializableCheck: { ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER] } })
})
export const persistor = persistStore(store)
export type RootState = ReturnType<typeof rootReducer>
