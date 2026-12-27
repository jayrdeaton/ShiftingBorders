import type { Holder } from './facts'
import { type Place, placeOf } from './search'
import type { BorderFile, Territory } from './territories'

// Why a spot's land changed: `at` is the year the timeline has it in, `year` the one it happened in, and there's more than one of
// `texts` when more happened to the place about then, any of which can be why.
export type Reason = { at: number; year: number; texts: string[] }

const MOST = 3
// The slider's year a date falls in (momentOf in territories.ts).
const yearFor = (moment: number) => Math.ceil(moment - 0.5)

type Told = { moment: number; date: string; text: string }
function toldIn({ territories, reasons }: BorderFile, place: Place | undefined, year: number, side: 'start' | 'end'): Told[] {
  const tell = ({ s, e, from, to, w, v }: Territory): Told[] => {
    const [moment, date, number] = side === 'start' ? [s, from, w] : [e, to, v]
    return number !== undefined && date !== undefined && yearFor(moment) === year ? [{ moment, date, text: reasons[number] }] : []
  }
  return (place?.members ?? []).flatMap((i) => tell(territories[i])).sort((a, b) => a.moment - b.moment)
}

// The reasons for the years a spot's land changed (changesOf in search.ts), as far as they're known: only what's said of the very
// outline that came then, or else of the one that went.
export function reasonsOf(file: BorderFile, isState: boolean, history: readonly Holder[], changes: readonly number[]): Reason[] {
  const changed = new Set(changes)
  return changes.flatMap((at) => {
    const run = history.findIndex(({ from, to }) => at >= from && at <= to)
    if (run < 0) return []
    const place = placeOf(file, isState, history[run].index)
    let told = toldIn(file, place, at, 'start')
    // The outline before can have been too short for a year of its own, as the one with the Alaska Purchase is.
    if (told.length > 0 && !changed.has(at - 1)) told = [...toldIn(file, place, at - 1, 'start'), ...told]
    if (told.length === 0) {
      const before = history[run - 1]
      const last = at > history[run].from ? place : before?.to === at - 1 ? placeOf(file, isState, before.index) : undefined
      told = toldIn(file, last, at, 'end')
    }
    const texts = [...new Set(told.map(({ text }) => text))].slice(-MOST)
    return texts.length > 0 ? [{ at, year: Number(told.at(-1)!.date.split('-')[0]), texts }] : []
  })
}

export const formatReason = ({ year, texts }: Reason) => (texts.length === 1 ? `${year}: ${texts[0]}` : `Around ${year}: ${texts.join('; ')}`)
