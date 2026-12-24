import { useState } from 'react'
import { useFrameCallback, useSharedValue } from 'react-native-reanimated'

import { FIRST_YEAR, LAST_YEAR } from './borders'
import type { Method } from './BorderMap'

const WAYS: { method: Method; names: boolean }[] = [
  { method: 'swap', names: true },
  { method: 'swap', names: false },
  { method: 'filter', names: true },
  { method: 'filter', names: false }
]
const SWEEPS = 4
const SETTLE_MS = 2500
const STEPS = 60

const summary = (name: string, gaps: number[]) => {
  const sorted = [...gaps].sort((a, b) => a - b)
  const at = (share: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))])
  const slow = Math.round((100 * gaps.filter((gap) => gap > 34).length) / gaps.length)
  return `${name} ${at(0.5)} / ${at(0.95)} / ${at(1)} ms, ${slow}% slow`
}

// Sweeps the year back and forth as a fast drag would, timing the frames of the JavaScript and UI threads. Built in with
// EXPO_PUBLIC_CHECK=1, as a Release build has no console to paste scripts/slider-check.js into.
export function useSliderCheck(setYear: (year: number) => void, setMethod: (method: Method) => void, setNames: (names: boolean) => void) {
  const [result, setResult] = useState<string | null>(null)
  const uiGaps = useSharedValue<number[]>([])
  const timer = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (timeSincePreviousFrame !== null)
      uiGaps.modify((gaps) => {
        'worklet'
        gaps.push(timeSincePreviousFrame)
        return gaps
      })
  }, false)

  const run = async () => {
    const lines = ['median / 95% / worst; slow is over 34 ms']
    for (const { method, names } of WAYS) {
      setMethod(method)
      setNames(names)
      setResult([...lines, 'Checking...'].join('\n'))
      await new Promise((done) => setTimeout(done, SETTLE_MS))
      uiGaps.set([])
      timer.setActive(true)
      const gaps: number[] = []
      let last = performance.now()
      for (let sweep = 0; sweep < SWEEPS; sweep++) {
        for (let step = 0; step <= STEPS; step++) {
          const share = sweep % 2 ? step / STEPS : 1 - step / STEPS
          setYear(Math.round(FIRST_YEAR + share * (LAST_YEAR - FIRST_YEAR)))
          await new Promise(requestAnimationFrame)
          const now = performance.now()
          gaps.push(now - last)
          last = now
        }
      }
      timer.setActive(false)
      lines.push(`${method}${names ? '' : ', no names'}: ${summary('JS', gaps)}; ${summary('UI', uiGaps.get())}`)
    }
    setMethod('swap')
    setNames(true)
    setResult(lines.join('\n'))
  }
  return { result, run }
}
