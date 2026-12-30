import { ColorPicker, resolveSeedColor, useAutoPaperTheme, useThemeSettings } from '@rific/auto-paper'
import { Button, SegmentedButtons, SettingsSection, SettingsToggle } from '@rific/feedback-press'
import { useToast } from '@rific/toaster'
import { BaseSettingsDialog, useLettering } from '@tastic/hud/chrome'
import type { GroundName } from '@tastic/map'
import type { ReactNode } from 'react'
import { Linking, StatusBar, StyleSheet, View } from 'react-native'
import { Text, useTheme } from 'react-native-paper'
import { useDispatch, useSelector } from 'react-redux'

import { release } from './constants/release'
import type { AreaUnit } from './facts'
import { COLORS, paletteOf } from './palette'
import { type MapView, type PlaySpeed, settingsActions } from './redux/settingsSlice'
import type { RootState } from './redux/store'
import { type ReportBy, reportMistake, type Shown, SUPPORT } from './report'

// Every source's credit, which their licenses ask for (CREDITS.md has them in full). The flags' own are under each, in the drawer.
const CREDITS: { title: string; links: [string, string][] }[] = [
  {
    title: 'Borders, adapted',
    links: [
      ['OpenHistoricalMap', 'https://www.openhistoricalmap.org/copyright'],
      ['Cliopatria (CC BY 4.0)', 'https://github.com/Seshat-Global-History-Databank/cliopatria'],
      ['historical-basemaps', 'https://github.com/aourednik/historical-basemaps']
    ]
  },
  {
    title: 'Facts',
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
  { title: 'App', links: [['Full credits and code (GPL-3.0)', 'https://github.com/jayrdeaton/ShiftingBorders/blob/main/CREDITS.md']] }
]

const LINKS = { privacy: 'https://shiftingborders.vercel.app/privacy' }

// Icons alone, as the Appearance row has: "Normal" doesn't fit beside one on a phone. Screen readers get the words.
const SPEEDS = [
  { value: 'slow', icon: 'tortoise', accessibilityLabel: 'Slow' },
  { value: 'normal', icon: 'walk', accessibilityLabel: 'Normal' },
  { value: 'fast', icon: 'rabbit', accessibilityLabel: 'Fast' }
]

// Headed in the sheet's own lettering
function Section({ title, children }: { title: string; children?: ReactNode }) {
  const { label } = useLettering()
  return (
    <SettingsSection label={title} labelStyle={label}>
      {children}
    </SettingsSection>
  )
}

// With the place, year and reason in the drawer filled in.
function Report({ shown, onReport }: { shown: Shown; onReport: (by: ReportBy) => void }) {
  const { onSurfaceVariant } = useTheme().colors
  return (
    <Section title='Report a mistake'>
      <Text variant='bodySmall' style={{ color: onSurfaceVariant }}>
        About {shown.territory ? `${shown.territory.n} in ${shown.year}` : `the map in ${shown.year}`}
      </Text>
      <View style={styles.report}>
        <Button icon='github' mode='outlined' textColor={onSurfaceVariant} style={styles.reportButton} onPress={() => onReport('github')}>
          GitHub
        </Button>
        <Button icon='email-outline' mode='outlined' textColor={onSurfaceVariant} style={styles.reportButton} onPress={() => onReport('email')}>
          Email
        </Button>
      </View>
    </Section>
  )
}

function Credits() {
  const color = { color: useTheme().colors.onSurfaceVariant }
  return (
    <View style={styles.credits}>
      {CREDITS.map(({ title, links }) => (
        <View key={title} style={styles.creditRow}>
          <Text variant='bodySmall' style={[color, styles.creditTitle]}>
            {title}
          </Text>
          <View style={styles.creditLinks}>
            {links.map(([name, url]) => (
              <Text key={url} variant='bodySmall' style={styles.link} onPress={() => Linking.openURL(url)} accessibilityRole='link'>
                {name}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

// The games' own sheet (@tastic/hud), as How Big? has it, with this app's settings under Appearance and the credits at its foot.
export function SettingsDialog({ visible, onDismiss, shown }: { visible: boolean; onDismiss: () => void; shown: Shown }) {
  const dispatch = useDispatch()
  const { error } = useToast()
  const { settings: theme, set } = useThemeSettings()
  const { dark } = useAutoPaperTheme()
  // Closed first, as the message would be behind it. The dialog's own parts can't show one: they're drawn outside the toasts' provider.
  const report = (by: ReportBy) => {
    onDismiss()
    reportMistake(by, shown).catch(() => error(by === 'email' ? `No email app here. Write to ${SUPPORT}` : "GitHub didn't open"))
  }
  const { areaUnit, mapColor, mapView, names, playSpeed } = useSelector((state: RootState) => state.settings)
  return (
    <BaseSettingsDialog presentation='page' links={LINKS} visible={visible} onDismiss={onDismiss} version={release.otaVersion} hideSound onUpdateError={(message) => error('Update check failed', message)}>
      {/* The page is on the theme's surface, not over the black space Providers has the status bar light for */}
      {visible && <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />}
      <View style={styles.sections}>
        <View style={styles.color}>
          <Section title='Color' />
          <ColorPicker value={resolveSeedColor(theme.color)} onChange={(color) => set({ color: paletteOf(color) })} colors={COLORS} size={40} />
        </View>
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
          <SettingsToggle label='Place Names' caption='State and people names on the map' icon={['label', 'label-off-outline']} value={names} onValueChange={(value) => dispatch(settingsActions.change({ names: value }))} />
        </View>
        <Report shown={shown} onReport={report} />
        <Section title='Credits'>
          <Credits />
        </Section>
      </View>
    </BaseSettingsDialog>
  )
}

const styles = StyleSheet.create({
  color: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  creditLinks: { flex: 1, gap: 6 },
  creditRow: { flexDirection: 'row', gap: 12 },
  creditTitle: { width: 60 },
  credits: { gap: 14 },
  link: { textDecorationLine: 'underline' },
  report: { flexDirection: 'row', gap: 12 },
  reportButton: { flex: 1 },
  sections: { gap: 16 },
  toggles: { marginVertical: -10 }
})
