// Puts right what OpenHistoricalMap says of why a border changed (build-reasons.mjs), until it's put right there, by the outline's
// number there: a new `start` or `end`, or null to show none. A mistake reported on GitHub goes here, and best of all there too.
export const CORRECTIONS = {}

// Their commoner slips.
const SPELLINGS = [
  ['acrossed', 'across'],
  ['Alphonso Albuquerque', 'Afonso de Albuquerque'],
  ['caputre', 'capture'],
  ['Comapany', 'Company'],
  ['conquere', 'conquer'],
  ['contorl', 'control'],
  ['Doubruja', 'Dobruja'],
  ['exinction', 'extinction'],
  ['Hyderabd', 'Hyderabad'],
  ['Ilinois', 'Illinois'],
  ['Isladns', 'Islands'],
  ['Lousianne', 'Louisiana'],
  ['Neapoolitans', 'Neapolitans'],
  ['occcupied', 'occupied'],
  ['Plebicite', 'Plebiscite'],
  ['Pyrennes', 'Pyrenees'],
  ['recoginzed', 'recognized'],
  ['Sourthern', 'Southern'],
  ['Teritorial', 'Territorial'],
  ['territoiral', 'territorial'],
  ['Transcaucasion', 'Transcaucasian'],
  ['indepndence', 'independence'],
  ['sovereighnty', 'sovereignty'],
  ['wtih', 'with'],
  ['Yugloslavia', 'Yugoslavia'],
  ["it's claim", 'its claim'],
  ["it's own", 'its own']
]
const LONGEST = 140
// What tells nobody anything on its own, isn't sure, or is about the drawing of the map.
const VAGUE = /^(act|law|decree)( no\.?)? ?[\d/-]+$|^(bdt formed|bremerhaven|deannexed|divided|expansion|invasion|jazeera|latin name|map change|reformed|restructure|solomon is|sovereignty)$|\?|map (view|depicts)|uncertain|possibly|probabl|may have|wikipedia|^ley \d|^[\d\s-]+$/i
// Written in Chinese, Japanese or Korean, or as a whole sentence in German.
const FOREIGN = /[\u3000-\u9fff\uac00-\ud7af]|\b(zwischen|für die)\b/

// One as it's shown, or undefined for one that isn't.
export function cleanReason(text) {
  if (!text) return undefined
  let clean = text
    // The date, which the drawer gives, and "Law No. 25 | 12nm maritime boundary".
    .replace(/^\d{4}(-\d\d){0,2}(ish)?( - |: ?)/, '')
    .replace(/^.*\| /, '')
    .replace(/\s*;\s*/g, '; ')
    .replace(/(\d)nm\b/g, '$1 nautical mile')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '')
    .trim()
  for (const [wrong, right] of SPELLINGS) clean = clean.replace(new RegExp(`\\b${wrong}\\b`, 'g'), right)
  if (clean.length < 4 || clean.length > LONGEST || VAGUE.test(clean) || FOREIGN.test(clean)) return undefined
  return clean[0].toUpperCase() + clean.slice(1)
}
