import { createReviewPrompt } from '@rific/review-prompt'
import { useEffect, useState } from 'react'

import { LAST_YEAR } from './territories'

// Asks for a store rating after a few good moments (useGoodMoments). The package decides when: three of them, three days after the
// app was first opened, once a version and 120 days apart. Never on the web, and never from a button.
const reviewPrompt = createReviewPrompt()

// How long a place's drawer has to have been open to count as reading about it, and how many years Play has to have covered.
const READ_MS = 20_000
const PLAYED_YEARS = 100
// How long the map has to be left alone after it, so the prompt doesn't come up as something else is opened.
const SETTLE_MS = 1000

type Now = { playing: boolean; reading: boolean; year: number; covered: boolean }

// The good moments here, as there's nothing to win: a place read about and closed, and the borders played through to today.
// `covered` is whether anything else is over the map, like the search or Settings, which holds the report back until it's gone.
export function useGoodMoments({ playing, reading, year, covered }: Now): void {
  const [earned, setEarned] = useState(false)
  const [playedFrom, setPlayedFrom] = useState<number | null>(null)

  useEffect(() => {
    if (!reading) return
    const since = Date.now()
    return () => {
      if (Date.now() - since >= READ_MS) setEarned(true)
    }
  }, [reading])

  // Where Play started, kept until it stops: by itself at the last year, or by a press before it.
  if (playing && playedFrom === null) setPlayedFrom(year)
  if (!playing && playedFrom !== null) {
    setPlayedFrom(null)
    if (year === LAST_YEAR && year - playedFrom >= PLAYED_YEARS) setEarned(true)
  }

  const busy = playing || reading || covered
  useEffect(() => {
    if (!earned || busy) return
    const timer = setTimeout(() => {
      setEarned(false)
      void reviewPrompt.goodMoment()
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [earned, busy])
}
