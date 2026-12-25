import { TouchableRipple } from '@rific/feedback-press'
import { type ReactNode, useMemo, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { Icon, Text, useTheme } from 'react-native-paper'
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated'

import { type AreaUnit, detailsOf, formatArea, formatDates, type Holder } from './facts'
import { type BorderFile, LAST_YEAR } from './territories'

const LARGEST = 8
// Faded in over this much of the drawer's rise, so none of it shows in the closed drawer's foot. Not from the very start, as
// Android can rest the closed drawer a little off its measure.
const FADE_FROM = 8
const FADE_IN = 24
// A history longer than this is cut to so many lines until it's asked for, so the facts under it show.
const SHORT_HISTORY = 280
const HISTORY_LINES = 5
// Where approximate borders come from (Territory's `x`).
const SOURCES = { 1: 'Cliopatria', 2: 'historical-basemaps' }

type Props = { file: BorderFile; year: number; shown: readonly number[]; selected: number | undefined; asked: boolean; history: readonly Holder[]; unit: AreaUnit; height: number; offset: SharedValue<number>; onYear: (year: number) => void; onPick: (index: number) => void }

function Heading({ icon, children }: { icon: string; children: ReactNode }) {
  const { onSurfaceVariant } = useTheme().colors
  return (
    <View style={[styles.iconRow, styles.heading]}>
      <Icon source={icon} size={16} color={onSurfaceVariant} />
      <Text variant='labelMedium' style={[styles.headingText, { color: onSurfaceVariant }]}>
        {children}
      </Text>
    </View>
  )
}

function Row({ left, right, on, onPress }: { left: string; right: string; on?: boolean; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <TouchableRipple onPress={onPress} style={[styles.press, on && { backgroundColor: colors.secondaryContainer }]}>
      <View style={styles.pressRow}>
        <Text variant='bodyMedium' style={styles.grow}>
          {left}
        </Text>
        <Text variant='bodyMedium' style={{ color: on ? colors.onSecondaryContainer : colors.onSurfaceVariant }}>
          {right}
        </Text>
      </View>
    </TouchableRipple>
  )
}

function Link({ icon, label, role, onPress }: { icon: string; label: string; role: 'button' | 'link'; onPress: () => void }) {
  const { colors, dark } = useTheme()
  // The blue is too dim to read on the dark drawer.
  const color = dark ? colors.onSurface : colors.primary
  return (
    <TouchableRipple onPress={onPress} accessibilityRole={role} style={styles.press}>
      <View style={styles.iconRow}>
        <Icon source={icon} size={18} color={color} />
        <Text variant='labelLarge' style={{ color }}>
          {label}
        </Text>
      </View>
    </TouchableRipple>
  )
}

// The start of the territory's Wikipedia article, with the link and license it asks for.
function Article({ title, history }: { title: string; history?: string }) {
  const { colors } = useTheme()
  const [whole, setWhole] = useState(false)
  return (
    <View style={styles.article}>
      {history && (
        <Text variant='bodyMedium' numberOfLines={whole || history.length <= SHORT_HISTORY ? undefined : HISTORY_LINES}>
          {history}
        </Text>
      )}
      <View style={styles.links}>
        {history && history.length > SHORT_HISTORY && <Link icon={whole ? 'chevron-up' : 'chevron-down'} label={whole ? 'Show less' : 'Show more'} role='button' onPress={() => setWhole(!whole)} />}
        <Link icon='wikipedia' label='Read it on Wikipedia' role='link' onPress={() => Linking.openURL(`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`)} />
      </View>
      {history && (
        <Text variant='bodySmall' style={{ color: colors.onSurfaceVariant }}>
          Shortened from the article,{' '}
          <Text variant='bodySmall' style={[styles.link, { color: colors.onSurfaceVariant }]} accessibilityRole='link' onPress={() => Linking.openURL('https://creativecommons.org/licenses/by-sa/4.0/')}>
            CC BY-SA 4.0
          </Text>
        </Text>
      )}
    </View>
  )
}

// What's under the timeline in the open drawer: the tapped place's holder that year and everyone who has held it, or with nothing
// tapped the year's largest. Always as tall, so the drawer doesn't move as the years go by.
export function Details({ file, year, shown, selected, asked, history, unit, height, offset, onYear, onPick }: Props) {
  const { colors } = useTheme()
  const quiet = { color: colors.onSurfaceVariant }
  const { territories } = file
  const details = useMemo(() => (selected === undefined ? null : detailsOf(file, selected, year, shown, unit)), [file, selected, year, shown, unit])
  const largest = useMemo(() => (asked ? [] : [...shown].sort((a, b) => (territories[b].km ?? 0) - (territories[a].km ?? 0)).slice(0, LARGEST)), [asked, shown, territories])
  const territory = selected === undefined ? null : territories[selected]

  const fade = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (height - offset.value - FADE_FROM) / FADE_IN)) }))

  return (
    <Animated.View style={fade}>
      <ScrollView showsVerticalScrollIndicator={false} style={{ height }} contentContainerStyle={styles.content}>
        {asked && (
          <View>
            <Text variant='titleLarge'>{territory?.n ?? `Nothing mapped here in ${year}`}</Text>
            {details?.about && (
              <Text variant='bodyMedium' style={quiet}>
                {details.about[0].toUpperCase() + details.about.slice(1)}
              </Text>
            )}
            {territory && (
              <Text variant='bodySmall' style={quiet}>
                These borders: {formatDates(territory)}
              </Text>
            )}
          </View>
        )}
        {territory?.x && (
          <Text variant='bodySmall' style={quiet}>
            Its borders and dates are approximate, from {SOURCES[territory.x]}.
          </Text>
        )}
        {details?.article && <Article key={details.article} title={details.article} history={details.history} />}
        {details && details.rows.length > 0 && (
          <View style={styles.rows}>
            {details.rows.map(({ icon, label, value }) => (
              <View key={label} style={styles.fact}>
                <View style={styles.factIcon}>
                  <Icon source={icon} size={18} color={colors.onSurfaceVariant} />
                </View>
                <Text variant='bodyMedium' style={[styles.label, quiet]}>
                  {label}
                </Text>
                <Text variant='bodyMedium' style={styles.grow}>
                  {value}
                </Text>
              </View>
            ))}
          </View>
        )}
        {asked && history.length > 0 && (
          <View>
            <Heading icon='history'>THIS SPOT THROUGH TIME</Heading>
            {history.map(({ name, from, to }) => (
              <Row key={from} left={name} right={to === LAST_YEAR ? `since ${from}` : from === to ? String(from) : `${from} to ${to}`} on={year >= from && year <= to} onPress={() => onYear(from)} />
            ))}
          </View>
        )}
        {!asked && (
          <View>
            <Heading icon='podium'>LARGEST IN {year}</Heading>
            {largest.map((i) => (
              <Row key={i} left={territories[i].n} right={formatArea(territories[i].km ?? 0, unit)} onPress={() => onPick(i)} />
            ))}
          </View>
        )}
      </ScrollView>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  article: { gap: 4 },
  content: { gap: 10, paddingBottom: 12, paddingTop: 4 },
  fact: { flexDirection: 'row', gap: 6 },
  factIcon: { height: 20, justifyContent: 'center' },
  grow: { flex: 1 },
  heading: { marginBottom: 4 },
  headingText: { letterSpacing: 2 },
  iconRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  label: { width: 92 },
  link: { textDecorationLine: 'underline' },
  links: { columnGap: 24, flexDirection: 'row', flexWrap: 'wrap' },
  press: { borderRadius: 8, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 6 },
  pressRow: { flexDirection: 'row', gap: 12 },
  rows: { gap: 6 }
})
