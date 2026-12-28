import { flagOf, type Holder, holderIn } from './facts'
import { OTHER_NAMES } from './otherNames'
import { finish, type Job, jobOf, type Steps } from './steps'
import { type BorderFile, FIRST_YEAR, firstYearOf, LAST_YEAR, lastYearOf } from './territories'

// Everything of one name in one place, however often its borders changed: `members` are its outlines, by their place in the file's
// list, and `spans` the years it's on the map. `words` is its name as it's searched.
export type Place = { key: string; name: string; isState: boolean; members: number[]; spans: [number, number][]; km: number; words: string }
// A place as it's shown and opened from a year: the year itself if it's on the map then, or else the closest it is, and its outline then.
export type Found = { index: number; year: number; about?: string; flag?: number }

const MOST = 60
// Two of a name are one place if they're no further apart than this, or than the larger is wide.
const NEAR_KM = 500
const KM_PER_DEGREE = 111.2
// historical-basemaps' own word for land whose people it doesn't know.
const NAMELESS = 'Unnamed'
// The letters that aren't another with a mark on it.
const LETTERS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' }

// Without accents, capitals or punctuation, so "sao paulo" finds São Paulo.
export const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’ʻʼ`]/g, '')
    .replace(/[ßæœøłđðþı]/g, (letter) => LETTERS[letter])
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    // The data has both, as in Saint Lucia and St Vincent.
    .replace(/\bst (?=.)/g, 'saint ')

// The other names, each with how likely it is to mean the place, 0 the most.
const othersOf = new Map<string, [name: string, rank: number][]>()
for (const [names, places] of OTHER_NAMES)
  places.forEach((place, rank) => {
    const others = othersOf.get(place) ?? []
    othersOf.set(place, others)
    for (const name of names.split(', ')) others.push([name, rank])
  })
// A shorter one has to be typed in full: "us" isn't the start of anything else people mean.
const SHORTEST_START = 5

function kmBetween(a: readonly number[], b: readonly number[]): number {
  const across = Math.abs(((a[0] - b[0] + 540) % 360) - 180) * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
  return Math.hypot(across, a[1] - b[1]) * KM_PER_DEGREE
}

function spansOf(years: [number, number][]): [number, number][] {
  const spans: [number, number][] = []
  for (const [from, to] of years.sort((a, b) => a[0] - b[0])) {
    const last = spans.at(-1)
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to)
    else spans.push([from, to])
  }
  return spans
}

const areTogether = (a: Place, b: Place) => a.spans.some(([from, to]) => b.spans.some((other) => from <= other[1] && to >= other[0]))

// How many outlines are gone through, and how many names, before a yield.
const OUTLINES = 64
const NAMES = 64

type Places = { places: Place[]; byMember: Map<number, Place> }

// The places of a file. Those with the same facts are one, and so are others of the name nearby, but never two that are on the
// map at once: there's a Punjab on each side of a border, and a San José in Uruguay and in Costa Rica.
function* gather({ territories }: BorderFile, isState: boolean): Steps<Places> {
  const byName = new Map<string, Map<string, Place>>()
  for (const [i, one] of territories.entries()) {
    if (i % OUTLINES === 0) yield
    const [from, to] = [firstYearOf(one), lastYearOf(one)]
    // Some come and go between two years, and are never on the map.
    if (from > to || one.n === NAMELESS) continue
    const parts = byName.get(one.n) ?? new Map<string, Place>()
    byName.set(one.n, parts)
    const id = one.f === undefined ? `at ${one.at}` : String(one.f)
    const part = parts.get(id)
    if (part) {
      part.members.push(i)
      part.spans.push([from, to])
      part.km = Math.max(part.km, one.km ?? 0)
    } else parts.set(id, { key: `${isState ? 'state' : 'country'} ${i}`, name: one.n, isState, members: [i], spans: [[from, to]], km: one.km ?? 0, words: parts.values().next().value?.words ?? plain(one.n) })
  }
  const places: Place[] = []
  let names = 0
  for (const parts of byName.values()) {
    if (++names % NAMES === 0) yield
    const ofName: Place[] = []
    for (const part of parts.values()) {
      part.spans = spansOf(part.spans)
      const { at } = territories[part.members[0]]
      const [same] = ofName
        .map((place) => ({ place, km: kmBetween(at, territories[place.members[0]].at) }))
        .filter(({ place, km }) => km <= Math.max(NEAR_KM, Math.sqrt(Math.max(place.km, part.km))) && !areTogether(place, part))
        .sort((a, b) => a.km - b.km)
      if (!same) {
        ofName.push(part)
        continue
      }
      const { place } = same
      place.members = [...place.members, ...part.members].sort((a, b) => a - b)
      place.spans = spansOf([...place.spans, ...part.spans])
      place.km = Math.max(place.km, part.km)
    }
    places.push(...ofName)
  }
  return { places, byMember: new Map(places.flatMap((place) => place.members.map((member) => [member, place]))) }
}

const known = new WeakMap<BorderFile, Job<Places>>()

// Found once for each file.
export function placesIn(file: BorderFile, isState: boolean): Job<Places> {
  const kept = known.get(file)
  if (kept) return kept
  const job = jobOf(gather(file, isState))
  known.set(file, job)
  return job
}
export const placesOf = (file: BorderFile, isState: boolean): Place[] => finish(placesIn(file, isState)).places

// The place an outline is one of. None for one with no name.
export const placeOf = (file: BorderFile, isState: boolean, index: number): Place | undefined => finish(placesIn(file, isState)).byMember.get(index)

// The years a spot's land changed, by who has held it: when each took it, and when the borders of the one holding it changed.
export function changesOf(file: BorderFile, isState: boolean, history: readonly Holder[]): number[] {
  return history.flatMap(({ index, from, to }) => {
    const place = placeOf(file, isState, index)
    const own = place ? (file.territories[place.members[0]].c ?? []) : []
    return [...(from > FIRST_YEAR ? [from] : []), ...own.filter((year) => year > from && year <= to)]
  })
}

// How well a name fits, 0 the best, or null: the whole name, all of another name for it, its start or whole words of it, the start of
// a word for each word asked, or anywhere in it.
function fitOf({ name, words }: Place, asked: string): number | null {
  if (words === asked) return 0
  const others = othersOf.get(name) ?? []
  const [rank] = others.flatMap(([other, rank]) => (other === asked ? [rank] : [])).sort((a, b) => a - b)
  // Between the whole name and its start, in the order the places are given.
  if (rank !== undefined) return (rank + 1) / 100
  const inside = ` ${words} `
  const each = asked.split(' ')
  if (words.startsWith(asked) || each.every((word) => inside.includes(` ${word} `))) return 1
  if (each.every((word) => inside.includes(` ${word}`))) return 2
  const starts = asked.length > 2 ? others.filter(([other]) => other.length >= SHORTEST_START && other.startsWith(asked)) : []
  if (starts.length) return 2 + Math.min(...starts.map(([, rank]) => rank)) / 100
  return words.includes(asked) ? 3 : null
}

// The best fits first, then countries before states, then the largest.
export function search(places: readonly Place[], text: string): Place[] {
  const asked = plain(text)
  if (!asked) return []
  return places
    .flatMap((place) => {
      const fit = fitOf(place, asked)
      return fit === null ? [] : [{ place, fit }]
    })
    .sort((a, b) => a.fit - b.fit || Number(a.place.isState) - Number(b.place.isState) || b.place.km - a.place.km)
    .slice(0, MOST)
    .map(({ place }) => place)
}

export function findIn({ territories, facts }: BorderFile, { members, spans }: Place, year: number): Found {
  const years = spans.map(([from, to]) => Math.min(to, Math.max(from, year)))
  const closest = years.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a))
  const index = holderIn(territories, members, closest, new Set(members)) ?? members[0]
  const { f } = territories[index]
  const found = f === undefined ? undefined : facts[f]
  return { index, year: closest, about: found?.about, flag: flagOf(found?.flags, closest) }
}

const formatSpan = ([from, to]: [number, number]) => (to === LAST_YEAR ? (from === FIRST_YEAR ? `${from} to today` : `since ${from}`) : from === to ? String(from) : `${from} to ${to}`)
// One that came and went more than twice gets its first and last years.
export const formatSpans = (spans: readonly [number, number][]) => (spans.length > 2 ? formatSpan([spans[0][0], spans.at(-1)![1]]) : spans.map(formatSpan).join(', '))
