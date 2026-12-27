import { TouchableRipple } from '@rific/feedback-press'
import { memo, type ReactNode, useMemo, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import { Icon, Text, useTheme } from 'react-native-paper'
import Animated, { type SharedValue, useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { type AreaUnit, detailsOf, formatArea, formatDates, type Holder } from './facts'
import { Flag, FlagCredit } from './Flag'
import { isReadable } from './palette'
import { formatReason, type Reason } from './reasons'
import { SOURCES } from './report'
import { type BorderFile, LAST_YEAR } from './territories'

const LARGEST = 8
// The room at each side of a row's text in its highlight, past what's above it. As much as there looks to be over and under the
// letters, whose line is taller than they are.
const ROW_SIDE = 12
// Faded in over this much of the drawer's rise, so none of it shows in the closed drawer's foot. Not from the very start, as
// Android can rest the closed drawer a little off its measure.
const FADE_FROM = 8
const FADE_IN = 24
type Tab = 'stats' | 'wiki' | 'history'
const TABS: { value: Tab; icon: string; label: string }[] = [
  { value: 'stats', icon: 'chart-bar', label: 'Stats' },
  { value: 'wiki', icon: 'wikipedia', label: 'Wiki' },
  { value: 'history', icon: 'history', label: 'History' }
]

type Props = { file: BorderFile; year: number; shown: readonly number[]; selected: number | undefined; isState: boolean; other: string | undefined; onOther: () => void; asked: boolean; history: readonly Holder[]; reasons: readonly Reason[]; reason: Reason | undefined; unit: AreaUnit; height: number; offset: SharedValue<number>; onYear: (year: number) => void; onPick: (index: number) => void }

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
    <TouchableRipple onPress={onPress} style={[styles.row, on && { backgroundColor: colors.secondaryContainer }]}>
      <View style={styles.rowInside}>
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

// A change of a holder's borders, under it, with why.
function ReasonRow({ reason: { at, year, texts }, on, onPress }: { reason: Reason; on: boolean; onPress: (at: number) => void }) {
  const { onSurface, onSurfaceVariant } = useTheme().colors
  const color = on ? onSurface : onSurfaceVariant
  return (
    <TouchableRipple onPress={() => onPress(at)} style={styles.row}>
      <View style={styles.rowInside}>
        <Text variant='bodySmall' style={[styles.reasonYear, { color }]}>
          {year}
        </Text>
        <Text variant='bodySmall' style={[styles.grow, { color }]}>
          {texts.join('; ')}
        </Text>
      </View>
    </TouchableRipple>
  )
}

function Link({ icon, label, role, onPress }: { icon: string; label: string; role: 'button' | 'link'; onPress: () => void }) {
  const { colors, dark } = useTheme()
  // The blue is too dim to read on the dark drawer, and a light color on the other.
  const color = !dark && isReadable(colors.primary, colors.surface) ? colors.primary : colors.onSurface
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
  return (
    <View style={styles.article}>
      {history && <Text variant='bodyMedium'>{history}</Text>}
      <Link icon='wikipedia' label='Read it on Wikipedia' role='link' onPress={() => Linking.openURL(`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`)} />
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

// Along the foot of the drawer, under what scrolls.
function TabBar({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.tabs, { borderTopColor: colors.outlineVariant }]} accessibilityRole='tablist'>
      {TABS.map(({ value, icon, label }) => {
        const on = value === tab
        return (
          <TouchableRipple key={value} onPress={() => onTab(value)} accessibilityRole='tab' accessibilityState={{ selected: on }} style={styles.tab}>
            <View style={styles.tabInside}>
              <View style={[styles.tabIcon, on && { backgroundColor: colors.secondaryContainer }]}>
                <Icon source={icon} size={20} color={on ? colors.onSecondaryContainer : colors.onSurfaceVariant} />
              </View>
              <Text variant='labelMedium' style={{ color: on ? colors.onSurface : colors.onSurfaceVariant }}>
                {label}
              </Text>
            </View>
          </TouchableRipple>
        )
      })}
    </View>
  )
}

// What's under the timeline in the open drawer: the tapped place's holder that year and everyone who has held it, or with nothing
// tapped the year's largest. The name and what goes with it don't scroll, nor do the tabs, and the tab stays as other places are tapped.
// Always as tall, so the drawer doesn't move as the years go by.
export function Details(props: Props) {
  const { height, offset } = props
  const [seen, setSeen] = useState(false)
  useAnimatedReaction(
    () => height - offset.value > FADE_FROM,
    (now, was) => {
      if (now !== was) scheduleOnRN(setSeen, now)
    },
    [height]
  )
  return <Contents {...props} seen={seen} />
}

// In the closed drawer it stays as it was, rather than being made again for every year that plays.
const Contents = memo(ContentsNow, (was, now) => !was.seen && !now.seen && was.height === now.height)

function ContentsNow({ file, year, shown, selected, isState, other, onOther, asked, history, reasons, reason, unit, height, offset, onYear, onPick }: Props & { seen: boolean }) {
  const { colors } = useTheme()
  const quiet = { color: colors.onSurfaceVariant }
  const { territories } = file
  const [tab, setTab] = useState<Tab>('stats')
  const details = useMemo(() => (selected === undefined ? null : detailsOf(file, selected, year, isState ? null : shown, unit)), [file, selected, year, shown, isState, unit])
  const largest = useMemo(() => (asked ? [] : [...shown].sort((a, b) => (territories[b].km ?? 0) - (territories[a].km ?? 0)).slice(0, LARGEST)), [asked, shown, territories])
  const territory = selected === undefined ? null : territories[selected]

  const fade = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (height - offset.value - FADE_FROM) / FADE_IN)) }))

  return (
    <Animated.View style={[fade, { height }]}>
      {asked && (
        <View style={[styles.head, { borderBottomColor: colors.outlineVariant }]}>
          <View>
            <View style={styles.name}>
              {territory && details?.flag !== undefined && <Flag index={details.flag} name={territory.n} />}
              <Text variant='titleLarge' numberOfLines={2} style={styles.shrink}>
                {territory?.n ?? `Nothing mapped here in ${year}`}
              </Text>
            </View>
            {details?.about && (
              <Text variant='bodyMedium' numberOfLines={2} style={quiet}>
                {details.about[0].toUpperCase() + details.about.slice(1)}
              </Text>
            )}
            {territory && (
              <Text variant='bodySmall' style={quiet}>
                These borders: {formatDates(territory)}
              </Text>
            )}
            {territory && reason && (
              <Text variant='bodyMedium' numberOfLines={2} style={styles.reason}>
                {formatReason(reason)}
              </Text>
            )}
            {other && <Link icon={isState ? 'arrow-up' : 'arrow-down'} label={other} role='button' onPress={onOther} />}
          </View>
        </View>
      )}
      {/* From the top again in another tab, or for another article. */}
      <ScrollView key={asked ? (tab === 'wiki' ? `wiki ${details?.article}` : tab) : 'largest'} showsVerticalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.content}>
        {asked && tab === 'stats' && territory?.x && (
          <Text variant='bodySmall' style={quiet}>
            Its borders and dates are approximate, from {SOURCES[territory.x]}.
          </Text>
        )}
        {asked && tab === 'stats' && details && (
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
        {asked && tab === 'stats' && details?.flag !== undefined && <FlagCredit index={details.flag} />}
        {asked && tab === 'wiki' && details?.article && <Article title={details.article} history={details.history} />}
        {asked && ((tab === 'stats' && !details) || (tab === 'wiki' && !details?.article)) && (
          <Text variant='bodyMedium' style={quiet}>
            {territory ? 'No Wikipedia article was found for it.' : 'History has who held this spot in other years.'}
          </Text>
        )}
        {asked && tab === 'history' && (
          <View>
            <Heading icon='history'>THIS SPOT THROUGH TIME</Heading>
            {history.map(({ name, from, to }) => (
              <View key={from}>
                <Row left={name} right={to === LAST_YEAR ? `since ${from}` : from === to ? String(from) : `${from} to ${to}`} on={year >= from && year <= to} onPress={() => onYear(from)} />
                {reasons
                  .filter(({ at }) => at >= from && at <= to)
                  .map((one) => (
                    <ReasonRow key={one.at} reason={one} on={one === reason} onPress={onYear} />
                  ))}
              </View>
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
      {asked && <TabBar tab={tab} onTab={setTab} />}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  article: { gap: 4 },
  content: { gap: 10, paddingBottom: 12, paddingHorizontal: ROW_SIDE, paddingTop: 8 },
  fact: { flexDirection: 'row', gap: 6 },
  factIcon: { height: 20, justifyContent: 'center' },
  grow: { flex: 1 },
  head: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 8, paddingTop: 4 },
  heading: { marginBottom: 4 },
  headingText: { letterSpacing: 2 },
  iconRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  label: { width: 92 },
  link: { textDecorationLine: 'underline' },
  name: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  press: { borderRadius: 8, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 6 },
  reason: { marginTop: 4 },
  reasonYear: { fontVariant: ['tabular-nums'], marginLeft: 12, width: 34 },
  row: { borderRadius: 8, marginHorizontal: -ROW_SIDE, paddingHorizontal: ROW_SIDE, paddingVertical: 6 },
  rowInside: { flexDirection: 'row', gap: 12 },
  rows: { gap: 6 },
  // As wide as the highlights, which it would cut off.
  scroll: { flex: 1, marginHorizontal: -ROW_SIDE },
  shrink: { flexShrink: 1 },
  tab: { borderRadius: 12, flex: 1 },
  tabIcon: { alignItems: 'center', borderRadius: 13, height: 26, justifyContent: 'center', width: 52 },
  tabInside: { alignItems: 'center', gap: 2, paddingVertical: 4 },
  tabs: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingTop: 4 }
})
