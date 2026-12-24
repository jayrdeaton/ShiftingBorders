import { IconButton } from '@rific/feedback-press'
import { memo, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Icon, Text, useTheme } from 'react-native-paper'
import { scheduleOnRN } from 'react-native-worklets'

import { FIRST_YEAR, LAST_YEAR } from './territories'

const SPAN = LAST_YEAR - FIRST_YEAR
const TICKS = [1500, 1600, 1700, 1800, 1900, 2000]
const BAR_HEIGHT = 26
const KNOB = 12
const TICK_WIDTH = 32

// How much changed in each stretch of years, so the busy times stand out (on a square root, or 1945 and 1960 hide the rest).
const Changes = memo(function Changes({ changes, width, color, faint = false }: { changes: readonly number[]; width: number; color: string; faint?: boolean }) {
  const bars = useMemo(() => {
    const count = Math.max(1, Math.floor(width / 4))
    const totals = Array<number>(count).fill(0)
    changes.forEach((n, i) => (totals[Math.min(count - 1, Math.floor((i / changes.length) * count))] += n))
    const most = Math.sqrt(Math.max(1, ...totals))
    return totals.map((n) => (Math.sqrt(n) / most) * BAR_HEIGHT)
  }, [changes, width])
  return (
    <View style={[styles.bars, { width }, faint && styles.faint]} pointerEvents='none'>
      {bars.map((height, i) => (
        <View key={i} style={[styles.bar, { backgroundColor: color, height }]} />
      ))}
    </View>
  )
})

const Ticks = memo(function Ticks({ width, color }: { width: number; color: string }) {
  return (
    <View style={styles.ticks}>
      {TICKS.map((tick) => (
        <Text key={tick} variant='labelSmall' style={[styles.tick, { color, left: Math.max(0, ((tick - FIRST_YEAR) / SPAN) * width - TICK_WIDTH / 2) }]}>
          {tick}
        </Text>
      ))}
    </View>
  )
})

type Props = { year: number; caption: string; captionIcon: string; changes: readonly number[]; playing: boolean; onYear: (year: number) => void; onPlay: () => void }

export function Timeline({ year, caption, captionIcon, changes, playing, onYear, onPlay }: Props) {
  const { colors } = useTheme()
  const [width, setWidth] = useState(0)
  const pick = (x: number) => width > 0 && onYear(Math.round(FIRST_YEAR + Math.min(1, Math.max(0, x / width)) * SPAN))
  // From the first touch, so the drawer never takes it for a drag of its own.
  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => scheduleOnRN(pick, e.x))
    .onUpdate((e) => scheduleOnRN(pick, e.x))
  const at = ((year - FIRST_YEAR) / SPAN) * width

  return (
    <View>
      <View style={styles.row}>
        <View style={styles.now}>
          <Text variant='headlineMedium' style={styles.year}>
            {year}
          </Text>
          <View style={styles.caption}>
            <Icon source={captionIcon} size={16} color={colors.onSurfaceVariant} />
            <Text variant='bodyMedium' numberOfLines={1} style={[styles.captionText, { color: colors.onSurfaceVariant }]}>
              {caption}
            </Text>
          </View>
        </View>
        <IconButton icon='step-backward' size={24} style={styles.button} onPress={() => onYear(year - 1)} disabled={year === FIRST_YEAR} accessibilityLabel='Previous year' />
        <IconButton icon={playing ? 'pause' : 'play'} mode='contained' containerColor={colors.primary} iconColor={colors.onPrimary} size={28} style={styles.button} onPress={onPlay} accessibilityLabel={playing ? 'Pause' : 'Play'} />
        <IconButton icon='step-forward' size={24} style={styles.button} onPress={() => onYear(year + 1)} disabled={year === LAST_YEAR} accessibilityLabel='Next year' />
      </View>
      <GestureDetector gesture={drag}>
        <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} role='slider' aria-label='Year' aria-valuemin={FIRST_YEAR} aria-valuemax={LAST_YEAR} aria-valuenow={year}>
          <Changes changes={changes} width={width} color={colors.primary} faint />
          <View style={[styles.line, { backgroundColor: colors.outlineVariant }]} pointerEvents='none' />
          {/* The years gone by, in full color. */}
          <View style={[styles.past, { width: at }]} pointerEvents='none'>
            <Changes changes={changes} width={width} color={colors.primary} />
            <View style={[styles.line, { backgroundColor: colors.primary }]} />
          </View>
          <View style={[styles.thumb, { backgroundColor: colors.onSurface, left: at - 1 }]} pointerEvents='none' />
          <View style={[styles.knob, { backgroundColor: colors.onSurface, left: at - KNOB / 2 }]} pointerEvents='none' />
        </View>
      </GestureDetector>
      <Ticks width={width} color={colors.onSurfaceVariant} />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { borderTopLeftRadius: 1, borderTopRightRadius: 1, flex: 1, marginHorizontal: 0.5 },
  bars: { alignItems: 'flex-end', bottom: 9, flexDirection: 'row', height: BAR_HEIGHT, left: 0, position: 'absolute' },
  button: { margin: 0 },
  caption: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  captionText: { flexShrink: 1 },
  faint: { opacity: 0.35 },
  knob: { borderRadius: KNOB / 2, bottom: 2, height: KNOB, position: 'absolute', width: KNOB },
  line: { bottom: 7, height: 2, left: 0, position: 'absolute', right: 0 },
  now: { flex: 1, marginRight: 8 },
  past: { bottom: 0, left: 0, overflow: 'hidden', position: 'absolute', top: 0 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  thumb: { bottom: 8, position: 'absolute', top: 4, width: 2 },
  tick: { position: 'absolute', textAlign: 'center', width: TICK_WIDTH },
  ticks: { height: 16 },
  track: { cursor: 'pointer', height: 48 },
  year: { fontVariant: ['tabular-nums'], fontWeight: '700' }
})
