import { SegmentedButtons, TouchableRipple } from '@rific/feedback-press'
import { useToast } from '@rific/toaster'
import { BaseSettingsDialog, useLettering } from '@tastic/hud/chrome'
import type { GroundName } from '@tastic/map'
import type { ReactNode } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { Icon, Text, useTheme } from 'react-native-paper'
import { useDispatch, useSelector } from 'react-redux'

import { release } from './constants/release'
import type { AreaUnit } from './facts'
import { type MapView, type PlaySpeed, settingsActions } from './redux/settingsSlice'
import type { RootState } from './redux/store'

// Every source's credit, which their licenses ask for (CREDITS.md has them in full). The flags' own are under each, in the drawer.
const CREDITS: { title: string; links: [string, string][] }[] = [
  {
    title: 'Borders, adapted from',
    links: [
      ['OpenHistoricalMap', 'https://www.openhistoricalmap.org/copyright'],
      ['Cliopatria (CC BY 4.0)', 'https://github.com/Seshat-Global-History-Databank/cliopatria'],
      ['historical-basemaps', 'https://github.com/aourednik/historical-basemaps']
    ]
  },
  {
    title: 'Facts and histories',
    links: [
      ['Wikidata', 'https://www.wikidata.org'],
      ['Wikimedia Commons', 'https://commons.wikimedia.org'],
      ['Wikipedia (CC BY-SA 4.0)', 'https://en.wikipedia.org']
    ]
  },
  {
    title: 'Map',
    links: [
      ['OpenFreeMap', 'https://openfreemap.org'],
      ['© OpenMapTiles', 'https://www.openmaptiles.org/'],
      ['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright']
    ]
  },
  { title: 'Free software, GPL-3.0', links: [['All credits and source code', 'https://github.com/jayrdeaton/ShiftingBorders/blob/main/CREDITS.md']] }
]

// Icons alone, as the Appearance row has: "Normal" doesn't fit beside one on a phone. Screen readers get the words.
const SPEEDS = [
  { value: 'slow', icon: 'tortoise', accessibilityLabel: 'Slow' },
  { value: 'normal', icon: 'walk', accessibilityLabel: 'Normal' },
  { value: 'fast', icon: 'rabbit', accessibilityLabel: 'Fast' }
]

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme()
  const { label } = useLettering()
  return (
    <View style={styles.section}>
      <Text variant='labelMedium' style={[styles.sectionLabel, { color: colors.onSurfaceVariant }, label]}>
        {title.toUpperCase()}
      </Text>
      {children}
    </View>
  )
}

// The shared sheet's own row look, as How Big? has it.
function Toggle({ title, caption, on, icons, onPress }: { title: string; caption: string; on: boolean; icons: [string, string]; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <TouchableRipple onPress={onPress} style={styles.toggle} role='switch' aria-checked={on} accessibilityLabel={title}>
      <View style={styles.toggleContent}>
        <View style={[styles.badge, { backgroundColor: on ? colors.tertiaryContainer : colors.surfaceVariant }]}>
          <Icon source={on ? icons[0] : icons[1]} size={18} color={on ? colors.tertiary : colors.onSurfaceVariant} />
        </View>
        <View style={styles.toggleText}>
          <Text variant='bodyLarge'>{title}</Text>
          <Text variant='bodySmall' numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>
            {caption}
          </Text>
        </View>
      </View>
    </TouchableRipple>
  )
}

function Credits() {
  const color = { color: useTheme().colors.onSurfaceVariant }
  return (
    <View style={styles.credits}>
      {CREDITS.map(({ title, links }) => (
        <View key={title} style={styles.creditRow}>
          <Text variant='labelSmall' style={color}>
            {title}:
          </Text>
          {links.map(([name, url]) => (
            <Text key={url} variant='labelSmall' style={[color, styles.link]} onPress={() => Linking.openURL(url)} accessibilityRole='link'>
              {name}
            </Text>
          ))}
        </View>
      ))}
    </View>
  )
}

// The games' own sheet (@tastic/hud), as How Big? has it, with this app's settings under Appearance and the credits at its foot.
export function SettingsDialog({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const dispatch = useDispatch()
  const { error } = useToast()
  const { areaUnit, mapColor, mapView, names, playSpeed } = useSelector((state: RootState) => state.settings)
  return (
    <BaseSettingsDialog visible={visible} onDismiss={onDismiss} version={release.otaVersion} hideSound onUpdateError={(message) => error('Update check failed', message)}>
      <View style={styles.sections}>
        <Section title='Playback speed'>
          <SegmentedButtons value={playSpeed} onValueChange={(value) => dispatch(settingsActions.change({ playSpeed: value as PlaySpeed }))} buttons={SPEEDS} />
        </Section>
        <Section title='Area'>
          <SegmentedButtons
            value={areaUnit}
            onValueChange={(value) => dispatch(settingsActions.change({ areaUnit: value as AreaUnit }))}
            buttons={[
              { value: 'km', label: 'Square km' },
              { value: 'mi', label: 'Square miles' }
            ]}
          />
        </Section>
        <Section title='Map'>
          <SegmentedButtons
            value={mapView}
            onValueChange={(value) => dispatch(settingsActions.change({ mapView: value as MapView }))}
            buttons={[
              { value: 'globe', label: 'Globe' },
              { value: 'flat', label: 'Flat' }
            ]}
          />
          <SegmentedButtons
            value={mapColor}
            onValueChange={(value) => dispatch(settingsActions.change({ mapColor: value as GroundName }))}
            buttons={[
              { value: 'vivid', label: 'Vivid' },
              { value: 'muted', label: 'Muted' }
            ]}
          />
        </Section>
        <View style={styles.toggles}>
          <Toggle title='Place Names' caption='State and people names on the map' on={names} icons={['label', 'label-off-outline']} onPress={() => dispatch(settingsActions.change({ names: !names }))} />
        </View>
        <Credits />
      </View>
    </BaseSettingsDialog>
  )
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', borderRadius: 10, height: 36, justifyContent: 'center', width: 36 },
  creditRow: { columnGap: 8, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  credits: { gap: 6 },
  link: { textDecorationLine: 'underline' },
  section: { gap: 12 },
  sectionLabel: { letterSpacing: 2 },
  sections: { gap: 16 },
  // Past the icon on both sides, so the press's highlight has room round it, as the sheet's own rows.
  toggle: { borderRadius: 12, marginHorizontal: -12, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 10 },
  toggleContent: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  toggleText: { flexShrink: 1 },
  toggles: { marginVertical: -10 }
})
