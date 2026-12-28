import { useEffect, useRef, useState } from 'react'

import { loadShore, type Outline, outlineOf } from './shoreline'
import { jobOf, soon } from './steps'
import type { BorderFile } from './territories'

// The white line round a place, null until it's worked out, which is done once the tap has been answered as it can take a moment.
// `asked` is what the place was picked by: while that or the place itself is the same, an old line stays until
// the new one is ready, so it doesn't go and come back as borders change with the years or on another tap in the same place.
export function useOutline(file: BorderFile | null, index: number | undefined, shown: readonly number[], asked: object | null): Outline | null {
  const [made, setMade] = useState<{ file: BorderFile; index: number; asked: object | null; outline: Outline } | null>(null)
  const going = useRef<{ file: BorderFile; asked: object | null; next: (() => void) | null } | null>(null)
  useEffect(() => {
    if (!file || index === undefined) {
      going.current = null
      return
    }
    // One at a time while it's the same place: a year's line is finished before the latest year's is started, as Play goes by
    // faster than a phone makes them.
    const last = going.current
    const run = last?.file === file && last.asked === asked ? last : { file, asked, next: null }
    const isWanted = () => going.current === run
    const make = () => {
      loadShore()
        .then((shore) => soon(shore, isWanted))
        .then((shore) => soon(jobOf(outlineOf(shore, file, index, shown)), isWanted))
        .then((outline) => {
          if (!isWanted()) return
          setMade({ file, index, asked, outline })
          const { next } = run
          run.next = null
          if (next) next()
          else going.current = null
        })
        .catch(() => {
          if (isWanted()) going.current = null
        })
    }
    if (run === last) run.next = make
    else {
      going.current = run
      setTimeout(() => isWanted() && make(), 0)
    }
  }, [file, index, shown, asked])
  return made && index !== undefined && made.file === file && (made.asked === asked || made.index === index) ? made.outline : null
}
