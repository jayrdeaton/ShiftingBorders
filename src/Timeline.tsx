import { IconButton } from '@rific/feedback-press'
import { memo, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Text, useTheme } from 'react-native-paper'
import { scheduleOnRN } from 'react-native-worklets'

import { FIRST_YEAR, LAST_YEAR } from './territories'

const SPAN = LAST_YEAR - FIRST_YEAR
const TICKS = [1500, 1600, 1700, 1800, 1900, 2000]
const BAR_HEIGHT = 24
const TICK_WIDTH = 32

// How much changed in each stretch of years, so the busy times stand out (on a square root, or 1945 and 1960 hide the rest).
const Changes = memo(function Changes({ changes, width, color }: { changes: readonly number[]; width: number; color: string }) {
  const bars = useMemo(() => {
    const count = Math.max(1, Math.floor(width / 4))
    const totals = Array<number>(count).fill(0)
    changes.forEach((n, i) => (totals[Math.min(count - 1, Math.floor((i / changes.length) * count))] += n))
    const most = Math.sqrt(Math.max(1, ...totals))
    return totals.map((n) => (Math.sqrt(n) / most) * BAR_HEIGHT)
  }, [changes, width])
  return (
    <View style={styles.bars} pointerEvents='none'>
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

type Props = { year: number; caption: string; changes: readonly number[]; playing: boolean; onYear: (year: number) => void; onPlay: () => void }

export function Timeline({ year, caption, changes, playing, onYear, onPlay }: Props) {
  const { colors } = useTheme()
  const [width, setWidth] = useState(0)
  const pick = (x: number) => width > 0 && onYear(Math.round(FIRST_YEAR + Math.min(1, Math.max(0, x / width)) * SPAN))
  // From the first touch, so the drawer never takes it for a drag of its own.
  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => scheduleOnRN(pick, e.x))
    .onUpdate((e) => scheduleOnRN(pick, e.x))

  return (
    <View>
      <View style={styles.row}>
        <IconButton icon='chevron-left' size={24} style={styles.button} onPress={() => onYear(year - 1)} disabled={year === FIRST_YEAR} accessibilityLabel='Previous year' />
        <Text variant='headlineSmall' style={styles.year}>
          {year}
        </Text>
        <IconButton icon='chevron-right' size={24} style={styles.button} onPress={() => onYear(year + 1)} disabled={year === LAST_YEAR} accessibilityLabel='Next year' />
        <Text variant='bodySmall' numberOfLines={2} style={[styles.caption, { color: colors.onSurfaceVariant }]}>
          {caption}
        </Text>
        <IconButton icon={playing ? 'pause' : 'play'} mode='contained' size={24} style={styles.button} onPress={onPlay} accessibilityLabel={playing ? 'Pause' : 'Play'} />
      </View>
      <GestureDetector gesture={drag}>
        <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} role='slider' aria-label='Year' aria-valuemin={FIRST_YEAR} aria-valuemax={LAST_YEAR} aria-valuenow={year}>
          <Changes changes={changes} width={width} color={colors.primary} />
          <View style={[styles.line, { backgroundColor: colors.outline }]} pointerEvents='none' />
          <View style={[styles.thumb, { backgroundColor: colors.onSurface, left: ((year - FIRST_YEAR) / SPAN) * width - 1.5 }]} pointerEvents='none' />
        </View>
      </GestureDetector>
      <Ticks width={width} color={colors.onSurfaceVariant} />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { flex: 1, marginHorizontal: 0.5, opacity: 0.6 },
  bars: { alignItems: 'flex-end', bottom: 8, flexDirection: 'row', height: BAR_HEIGHT, left: 0, position: 'absolute', right: 0 },
  button: { margin: 0 },
  caption: { flex: 1, marginHorizontal: 8 },
  line: { bottom: 7, height: 1, left: 0, position: 'absolute', right: 0 },
  row: { alignItems: 'center', flexDirection: 'row' },
  thumb: { borderRadius: 2, bottom: 2, position: 'absolute', top: 4, width: 3 },
  tick: { position: 'absolute', textAlign: 'center', width: TICK_WIDTH },
  ticks: { height: 16 },
  track: { cursor: 'pointer', height: 44 },
  year: { fontVariant: ['tabular-nums'], fontWeight: '700', minWidth: 62, textAlign: 'center' }
})
