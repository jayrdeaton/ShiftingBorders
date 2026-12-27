import { Linking, Platform } from 'react-native'

import { expo } from '../app.json'
import { release } from './constants/release'
import { formatDates } from './facts'
import { formatReason, type Reason } from './reasons'
import type { Territory } from './territories'

const ISSUES = 'https://github.com/jayrdeaton/ShiftingBorders/issues/new'
export const SUPPORT = 'support@infinitetoken.com'
export const SOURCES = { 0: 'OpenHistoricalMap', 1: 'Cliopatria', 2: 'historical-basemaps' }

export type ReportBy = 'github' | 'email'

// What the drawer shows: the year, and the place where one is picked.
export type Shown = { year: number; territory?: Territory; reason?: Reason }

// Opens a new issue on GitHub or a new email with it filled in, to be looked over and sent there. It says nothing of who or where the
// person is: the spot is the place's own, not the one pressed. Rejects where there's no app for email.
export function reportMistake(by: ReportBy, { year, territory, reason }: Shown): Promise<unknown> {
  const isEmail = by === 'email'
  const heading = (text: string) => [isEmail ? text : `**${text}**`, '', '', '']
  const place = territory && [`- Place: ${territory.n}`, `- These borders: ${formatDates(territory)}`, `- Reason shown: ${reason ? formatReason(reason) : 'none'}`, `- Source of the borders: ${SOURCES[territory.x ?? 0]}`, `- On OpenHistoricalMap: https://www.openhistoricalmap.org/#map=5/${territory.at[1]}/${territory.at[0]}&date=${year}-07-01`]
  const lines = [...heading('What is wrong?'), ...heading('What should it say, and where can that be checked?'), '---', `- Year: ${year}`, ...(place ?? []), `- App: ${expo.version} (${release.otaVersion}) on ${Platform.OS}`]
  const title = territory ? `${territory.n}, ${year}` : String(year)
  if (isEmail) {
    // Mail apps want both characters of a line's end.
    const url = `mailto:${SUPPORT}?subject=${encodeURIComponent(`Shifting Borders: ${title}`)}&body=${encodeURIComponent(lines.join('\r\n'))}`
    // In the same tab on the web, as a new one would stay open and empty.
    return Platform.OS === 'web' ? Promise.resolve(window.location.assign(url)) : Linking.openURL(url)
  }
  return Linking.openURL(`${ISSUES}?title=${encodeURIComponent(`${title}: `)}&body=${encodeURIComponent(lines.join('\n'))}`)
}
