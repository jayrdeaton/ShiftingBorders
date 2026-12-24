import { memo, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { scheduleOnRN } from 'react-native-worklets'

import { FIRST_YEAR, LAST_YEAR } from './borders'

const SPAN = LAST_YEAR - FIRST_YEAR
const TICKS = [1500, 1600, 1700, 1800, 1900, 2000]
const BAR_HEIGHT = 28
const TICK_WIDTH = 32

// How much changed in each stretch of years, so the busy times stand out (on a square root, or 1945 and 1960 hide the rest).
const Changes = memo(function Changes({ changes, width }: { changes: readonly number[]; width: number }) {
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
        <View key={i} style={[styles.bar, { height }]} />
      ))}
    </View>
  )
})

type Props = { year: number; changes: readonly number[]; playing: boolean; onYear: (year: number) => void; onPlay: () => void; onStep: (by: number) => void }

export function Timeline({ year, changes, playing, onYear, onPlay, onStep }: Props) {
  const [width, setWidth] = useState(0)
  const pick = (x: number) => width > 0 && onYear(Math.round(FIRST_YEAR + Math.min(1, Math.max(0, x / width)) * SPAN))
  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => scheduleOnRN(pick, e.x))
    .onUpdate((e) => scheduleOnRN(pick, e.x))
  const at = ((year - FIRST_YEAR) / SPAN) * width

  return (
    <View>
      <View style={styles.row}>
        <Button label='Previous year' text='‹' onPress={() => onStep(-1)} />
        <Text style={styles.year}>{year}</Text>
        <Button label='Next year' text='›' onPress={() => onStep(1)} />
        <View style={styles.spacer} />
        <Button label={playing ? 'Pause' : 'Play'} text={playing ? 'Pause' : 'Play'} onPress={onPlay} />
      </View>
      <GestureDetector gesture={drag}>
        <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} role='slider' aria-label='Year' aria-valuemin={FIRST_YEAR} aria-valuemax={LAST_YEAR} aria-valuenow={year}>
          <Changes changes={changes} width={width} />
          <View style={styles.line} pointerEvents='none' />
          <View style={[styles.thumb, { left: at - 1.5 }]} pointerEvents='none' />
        </View>
      </GestureDetector>
      <View style={styles.ticks}>
        {TICKS.map((tick) => (
          <Text key={tick} style={[styles.tick, { left: Math.max(0, ((tick - FIRST_YEAR) / SPAN) * width - TICK_WIDTH / 2) }]}>
            {tick}
          </Text>
        ))}
      </View>
    </View>
  )
}

export function Button({ label, text, on, onPress }: { label: string; text: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable role='button' aria-label={label} onPress={onPress} style={[styles.button, on && styles.buttonOn]}>
      <Text style={styles.buttonText}>{text}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  bar: { backgroundColor: '#7fb2dd', flex: 1, marginHorizontal: 0.5 },
  bars: { alignItems: 'flex-end', bottom: 8, flexDirection: 'row', height: BAR_HEIGHT, left: 0, position: 'absolute', right: 0 },
  button: { alignItems: 'center', backgroundColor: '#2b3440', borderRadius: 18, height: 36, justifyContent: 'center', minWidth: 36, paddingHorizontal: 12 },
  buttonOn: { backgroundColor: '#2f6fa8' },
  buttonText: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  line: { backgroundColor: '#5d6b7a', bottom: 7, height: 1, left: 0, position: 'absolute', right: 0 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  spacer: { flex: 1 },
  thumb: { backgroundColor: '#ffffff', borderRadius: 2, bottom: 2, position: 'absolute', top: 4, width: 3 },
  tick: { color: '#aab6c2', fontSize: 11, position: 'absolute', textAlign: 'center', width: TICK_WIDTH },
  ticks: { height: 16 },
  track: { cursor: 'pointer', height: 48 },
  year: { color: '#ffffff', fontSize: 28, fontVariant: ['tabular-nums'], fontWeight: '700', minWidth: 70, textAlign: 'center' }
})
