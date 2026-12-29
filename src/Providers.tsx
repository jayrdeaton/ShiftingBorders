import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { Provider as ThemeProvider, themeActions, type ThemeSettings } from '@rific/auto-paper'
import { FeedbackPressProvider, type HapticSettings, Pressable, useFeedbackBridgeProps } from '@rific/feedback-press'
import { Toaster, ToastProvider, useToast } from '@rific/toaster'
import { UpdateDialog } from '@tastic/hud/chrome'
import { useFonts } from 'expo-font'
import { type ReactNode, useCallback, useMemo } from 'react'
import { StatusBar, StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import * as RNPaper from 'react-native-paper'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Provider as ReduxProvider, shallowEqual, useDispatch, useSelector } from 'react-redux'
import { PersistGate } from 'redux-persist/integration/react'

import { settingsActions } from './redux/settingsSlice'
import { persistor, type RootState, store } from './redux/store'
import { WindowSafeArea } from './WindowSafeArea'

type Props = { children: ReactNode }

function Theme({ children }: Props) {
  const settings = useSelector((state: RootState) => state.theme, shallowEqual)
  const dispatch = useDispatch()
  const onChange = useCallback((next: ThemeSettings) => dispatch(themeActions.initialize(next)), [dispatch])
  useFonts(MaterialCommunityIcons.font)
  return (
    <ThemeProvider initialValue={settings} onChange={onChange} statusBar={false}>
      {children}
    </ThemeProvider>
  )
}

function Feedback({ children }: Props) {
  const vibrate = useSelector((state: RootState) => state.settings.vibrate)
  const dispatch = useDispatch()
  const initialValue = useMemo(() => ({ vibrate }), [vibrate])
  const onChange = useCallback((next: HapticSettings) => dispatch(settingsActions.change({ vibrate: next.vibrate })), [dispatch])
  const bridge = useFeedbackBridgeProps({ initialValue, onChange })
  return (
    <FeedbackPressProvider {...bridge} paper={RNPaper}>
      {children}
    </FeedbackPressProvider>
  )
}

function Updates() {
  const { error } = useToast()
  return <UpdateDialog onError={error} />
}

// As How Big? has them, so the drawer, the settings and the update prompt are the same.
export function Providers({ children }: Props) {
  return (
    <GestureHandlerRootView style={styles.root}>
      {/* Over black space in both modes. On iOS app.json has it light from the start too. */}
      <StatusBar barStyle='light-content' />
      <SafeAreaProvider>
        <WindowSafeArea>
          <ReduxProvider store={store}>
            <PersistGate persistor={persistor}>
              <Theme>
                <Feedback>
                  <ToastProvider pressable={Pressable} paper={RNPaper}>
                    {children}
                    <Updates />
                    <Toaster position='top' limit={1} historyButton={null} clearButton={null} historyModal={null} />
                  </ToastProvider>
                </Feedback>
              </Theme>
            </PersistGate>
          </ReduxProvider>
        </WindowSafeArea>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({ root: { flex: 1 } })
