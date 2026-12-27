import { type BorderFile, type Dated, type DatedFlag, firstYearOf, isOn, lastYearOf, type Territory } from './territories'

export type AreaUnit = 'km' | 'mi'
export type Fact = { icon: string; label: string; value: string }
export type Holder = { index: number; name: string; from: number; to: number }

const KM2_PER_MI2 = 2.589988
// How far from the year a count of people may be, and still be given (with its own year).
const PEOPLE_YEARS = 25
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// To so many figures, in words from a million up: "1.8 million", "670,000".
function formatRound(value: number, figures: number): string {
  const round = Number(value.toPrecision(figures))
  if (round >= 1e9) return `${Number((round / 1e9).toPrecision(figures))} billion`
  if (round >= 1e6) return `${Number((round / 1e6).toPrecision(figures))} million`
  return round.toLocaleString()
}
export const formatArea = (km2: number, unit: AreaUnit) => (unit === 'mi' ? `${formatRound(km2 / KM2_PER_MI2, 2)} mi²` : `${formatRound(km2, 2)} km²`)
const formatYear = (year: number) => (year < 0 ? `${-year} BC` : String(year))

function formatDate(date: string): string {
  const [year, month, day] = date.split('-')
  if (!month) return year
  const name = MONTHS[Number(month) - 1]
  return day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`
}
export const formatDates = ({ from, to, x }: Territory) => (x ? `about ${from} to ${to}` : to ? `${formatDate(from)} to ${formatDate(to)}` : `since ${formatDate(from)}`)

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

// Those of the year: the newest of the ones with dates that take it in, else the ones with none.
function inYear(list: readonly Dated[] = [], year: number, most = 1): string[] {
  const now = list.filter(([, from, to]) => (from !== null || to !== null) && (from ?? -Infinity) <= year && (to ?? Infinity) >= year)
  const found = now.length ? now.sort((a, b) => (b[1] ?? -Infinity) - (a[1] ?? -Infinity)).slice(0, 1) : list.filter(([, from, to]) => from === null && to === null).slice(0, most)
  return [...new Set(found.map(([name]) => name))]
}

// The one flown in a year: of those whose dates take it in, the newest.
export const flagOf = (flags: readonly DatedFlag[] = [], year: number) => flags.filter(([, from, to]) => (from ?? -Infinity) <= year && (to ?? Infinity) >= year).sort((a, b) => (b[1] ?? -Infinity) - (a[1] ?? -Infinity))[0]?.[0]

export type Details = { flag?: number; about?: string; article?: string; history?: string; rows: Fact[] }

// What the drawer says of a territory in a year. `shown` is everything on the map then, for where it comes in size, or null for a
// state, as only some countries have theirs.
export function detailsOf({ territories, facts }: BorderFile, index: number, year: number, shown: readonly number[] | null, unit: AreaUnit): Details {
  const territory = territories[index]
  const found = territory.f === undefined ? {} : facts[territory.f]
  const rows: Fact[] = []
  const add = (icon: string, label: string, value: string | string[] | undefined) => value?.length && rows.push({ icon, label, value: typeof value === 'string' ? value : value.join(', ') })

  const { km } = territory
  if (km) {
    const rank = shown && shown.filter((i) => (territories[i].km ?? 0) > km).length + 1
    add('vector-square', 'Size', `${formatArea(km, unit)}${rank === null ? '' : `, ${rank === 1 ? 'the largest' : `${ordinal(rank)} largest`} on the map`}`)
    const largest = territories.filter((one) => (territory.f === undefined ? one.n === territory.n : one.f === territory.f)).reduce((a, b) => ((b.km ?? 0) > (a.km ?? 0) ? b : a))
    if (largest.km && largest.km > km * 1.1) add('arrow-expand-all', 'At its largest', `${formatArea(largest.km, unit)}, in ${firstYearOf(largest)}`)
  }
  const people = found.people?.reduce((a, b) => (Math.abs(b[0] - year) < Math.abs(a[0] - year) ? b : a))
  if (people && Math.abs(people[0] - year) <= PEOPLE_YEARS) add('account-group', 'People', `${formatRound(people[1], 3)}${people[0] === year ? '' : ` (${people[0]})`}`)
  add('city', 'Capital', inYear(found.capital, year, 2))
  add('crown', 'Head of state', inYear(found.ruler, year))
  add('bank', 'Government', inYear(found.government, year))
  add('translate', 'Languages', found.language)
  add('hands-pray', 'Religion', found.faith)
  add('cash', 'Money', inYear(found.money, year))
  add('calendar-start', 'Began', found.began === undefined ? undefined : formatYear(found.began))
  add('calendar-end', 'Ended', found.ended === undefined ? undefined : formatYear(found.ended))
  add('arrow-left', 'Came before', found.before)
  add('arrow-right', 'Came after', found.after)
  return { flag: flagOf(found.flags, year), about: found.about, article: found.article, history: found.history, rows }
}

// Who has held a spot, in order, one after another. Where two did at once it's the smaller, which is drawn on top.
export function historyOf({ territories }: BorderFile, holders: readonly number[], sought?: ReadonlySet<number>): Holder[] {
  const turns = [...new Set(holders.flatMap((i) => [firstYearOf(territories[i]), lastYearOf(territories[i]) + 1]))].sort((a, b) => a - b)
  const history: Holder[] = []
  for (let k = 0; k + 1 < turns.length; k++) {
    const index = holderIn(territories, holders, turns[k], sought)
    if (index === undefined) continue
    const last = history.at(-1)
    if (last && last.name === territories[index].n && last.to === turns[k] - 1) last.to = turns[k + 1] - 1
    else history.push({ index, name: territories[index].n, from: turns[k], to: turns[k + 1] - 1 })
  }
  return history
}

// Of a place opened from the search, its largest outline there, as many had one far from the rest (Norway's Svalbard). Else the
// last, which is the smallest.
export function holderIn(territories: readonly Territory[], holders: readonly number[], year: number, sought?: ReadonlySet<number>): number | undefined {
  const isHere = (i: number) => isOn(territories[i], year)
  const own = sought ? holders.filter((i) => sought.has(i) && isHere(i)) : []
  if (own.length > 0) return own.reduce((a, b) => ((territories[b].km ?? 0) >= (territories[a].km ?? 0) ? b : a))
  return holders.findLast(isHere)
}
