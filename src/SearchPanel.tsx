import { Pressable, TouchableRipple } from '@rific/feedback-press'
import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { BackHandler, FlatList, Platform, StyleSheet, View } from 'react-native'
import { Icon, Searchbar, Surface, Text, useTheme } from 'react-native-paper'

import { Flag, FLAG_WIDTH } from './Flag'
import { findIn, formatSpans, type Found, type Place, placesOf, search } from './search'
import type { BorderFile } from './territories'

const MAX_WIDTH = 560
const MAX_LIST = 460
// Room left under the list for a phone's keyboard.
const KEYBOARD = 350
const MIN_LIST = 150
const BAR = 56

type Props = { file: BorderFile; stateFile: BorderFile | null; year: number; top: number; height: number; onFind: (place: Place, found: Found) => void; onClose: () => void }

const Result = memo(function Result({ file, place, year, onFind }: { file: BorderFile; place: Place; year: number; onFind: Props['onFind'] }) {
  const quiet = useTheme().colors.onSurfaceVariant
  const found = useMemo(() => findIn(file, place, year), [file, place, year])
  const about = found.about ?? (place.isState ? 'state or province' : undefined)
  return (
    <TouchableRipple onPress={() => onFind(place, found)} accessibilityRole='button' style={styles.result}>
      <View style={styles.resultRow}>
        <View style={styles.flag}>{found.flag === undefined ? <Icon source={place.isState ? 'map-marker-outline' : 'earth'} size={22} color={quiet} /> : <Flag index={found.flag} name={place.name} />}</View>
        <View style={styles.grow}>
          <Text variant='bodyLarge' numberOfLines={1}>
            {place.name}
          </Text>
          <Text variant='bodySmall' numberOfLines={1} style={{ color: quiet }}>
            {formatSpans(place.spans)}
            {about && ` · ${about}`}
          </Text>
        </View>
      </View>
    </TouchableRipple>
  )
})

// Finds a country, people, state or province of any year by its name. Mounted only while it's open, over the map and the drawer.
export function SearchPanel({ file, stateFile, year, top, height, onFind, onClose }: Props) {
  const { colors } = useTheme()
  const [text, setText] = useState('')
  const asked = useDeferredValue(text)
  const places = useMemo(() => [...placesOf(file, false), ...(stateFile ? placesOf(stateFile, true) : [])], [file, stateFile])
  const results = useMemo(() => search(places, asked), [places, asked])
  const fileOf = ({ isState }: Place) => (isState && stateFile ? stateFile : file)

  useEffect(() => {
    const back = Platform.OS === 'android' ? BackHandler.addEventListener('hardwareBackPress', () => (onClose(), true)) : undefined
    return () => back?.remove()
  }, [onClose])
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    // On its way down to the text box, which keeps its keys to itself.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const findFirst = () => {
    // Not the deferred ones, which can be a letter behind.
    const [first] = search(places, text)
    if (first) onFind(first, findIn(fileOf(first), first, year))
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable hapticDisabled soundDisabled style={[StyleSheet.absoluteFill, styles.scrim]} onPress={onClose} accessibilityLabel='Close the search' />
      <View style={[styles.place, { top }]} pointerEvents='box-none'>
        <Surface elevation={3} style={[styles.panel, { backgroundColor: colors.surface }]}>
          <Searchbar value={text} onChangeText={setText} onSubmitEditing={findFirst} blurOnSubmit={false} placeholder='Search any year' autoFocus autoCorrect={false} returnKeyType='go' icon='arrow-left' onIconPress={onClose} searchAccessibilityLabel='Close the search' style={styles.bar} inputStyle={styles.input} />
          {results.length > 0 && (
            // From the top again for other words.
            <FlatList key={asked} data={results} keyExtractor={({ key }) => key} renderItem={({ item }) => <Result file={fileOf(item)} place={item} year={year} onFind={onFind} />} keyboardShouldPersistTaps='handled' keyboardDismissMode='on-drag' style={{ maxHeight: Math.max(MIN_LIST, Math.min(MAX_LIST, height - top - BAR - (Platform.OS === 'web' ? top : KEYBOARD))) }} contentContainerStyle={styles.list} />
          )}
          {results.length === 0 && (
            <Text variant='bodyMedium' style={[styles.note, { color: colors.onSurfaceVariant }]}>
              {asked.trim() ? 'Nothing on the map has that name.' : 'Countries, peoples, states and provinces from 1500 to today.'}
            </Text>
          )}
        </Surface>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { backgroundColor: 'transparent', height: BAR },
  flag: { alignItems: 'center', width: FLAG_WIDTH },
  grow: { flex: 1 },
  input: { minHeight: BAR },
  list: { paddingBottom: 8 },
  note: { paddingBottom: 16, paddingHorizontal: 20, paddingTop: 4 },
  panel: { borderRadius: 28, overflow: 'hidden' },
  place: { alignSelf: 'center', maxWidth: MAX_WIDTH, paddingHorizontal: 8, position: 'absolute', width: '100%' },
  result: { paddingHorizontal: 16, paddingVertical: 8 },
  resultRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  scrim: { backgroundColor: 'rgba(0, 0, 0, 0.35)' }
})
