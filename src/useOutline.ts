import { useEffect, useState } from 'react'

import { loadShore, type Outline, outlineOf } from './shoreline'
import type { BorderFile } from './territories'

// The white line round a place, null until it's worked out, which is done once the tap has been answered as it can take a moment.
export function useOutline(file: BorderFile | null, index: number | undefined, shown: readonly number[]): Outline | null {
  const [made, setMade] = useState<{ index: number; outline: Outline } | null>(null)
  useEffect(() => {
    if (!file || index === undefined) return
    let isWanted = true
    const timer = setTimeout(() => {
      loadShore().then(
        (shore) => isWanted && setMade({ index, outline: outlineOf(shore, file, index, shown) }),
        () => {}
      )
    }, 0)
    return () => {
      isWanted = false
      clearTimeout(timer)
    }
  }, [file, index, shown])
  // Its old line stays through a change of year, but not another place's.
  return made && made.index === index ? made.outline : null
}
