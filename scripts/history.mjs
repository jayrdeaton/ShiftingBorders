// The first sentences of a Wikipedia article's introduction, as plain text for the drawer.
const MOST = 950
// Pronunciations, names in other scripts and the like, which mean little read quickly: "(Russian: ...; IPA: ...)".
const ASIDE = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]|[ˈˌːɪʊəɛɔæʃʒŋθð]|\b(lit|pronounced|pronunciation|romani[sz]ed|IPA|translit|listen)\b|^\s|^[;:,]|^$|^[\p{Lu}][\p{L} -]+: /u
// A full stop after one of these doesn't end a sentence.
const SHORT = /(?:^|[\s(])(?:\p{Lu}|c|ca|r|d|b|fl|St|Dr|Mr|Mrs|Gen|Col|Lt|Sr|Jr|No|vs|etc|approx|e\.g|i\.e|lit|\p{Lu}\.\p{Lu}|a\.k\.a|B\.C|A\.D|sq|pop)\.$/u

// A year up to 1989 or a century: what a paragraph of history is full of, and one of geography or statistics isn't.
const DATE = /(?<![\d,.])\b(?:[1-9]\d\d|1[0-8]\d\d|19[0-8]\d)s?\b(?![,.]\d)|\bcentur(?:y|ies)\b/g
// The map starts in 1500, so a long history is told from about then.
const RECENT = /(?<![\d,.])\b(?:14[5-9]\d|1[5-9]\d\d|20[0-2]\d)s?\b(?![,.]\d)|\b(?:1[5-9]|20)th[- ]|\b(?:fif|six|seven|eigh|nine)teenth[- ]|\btwentieth[- ]/

const COUNTRY = / is (?:an?|the) [^,;]*\b(?:country|city-state|microstate|island|archipelago|territory)\b/

// The article's opening, or for one that opens with where a country is and how big, its first sentence and then its history
// since about 1500.
export function shortHistory(extract) {
  const paragraphs = extract.split(/\n+/).filter((paragraph) => paragraph.trim())
  if (paragraphs.length === 0) return undefined
  const dates = paragraphs.map((paragraph) => paragraph.match(DATE)?.length ?? 0)
  const [opening] = sentencesOf(paragraphs[0])
  const past = COUNTRY.test(opening ?? '') && dates[0] < 2 ? dates.findIndex((count) => count >= 3) : -1
  const told = past > 0 ? sentencesOf(paragraphs.slice(past).join(' ')) : []
  const sentences =
    past > 0
      ? [
          sentencesOf(paragraphs[0])[0],
          ...told.slice(
            Math.max(
              0,
              told.findIndex((sentence) => RECENT.test(sentence))
            )
          )
        ]
      : sentencesOf(paragraphs.join(' '))
  let kept = ''
  for (const sentence of sentences) {
    if (kept && kept.length + sentence.length > MOST) break
    kept += (kept ? ' ' : '') + sentence
  }
  // A bracket left open is an article's own slip, and what's round it makes no sense.
  const whole = kept.split('(').length === kept.split(')').length
  return kept.length < 40 || !whole ? undefined : kept
}

function sentencesOf(paragraph) {
  let text = paragraph
    .replace(/ ?\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  for (let last; last !== text;) {
    last = text
    text = text.replace(/ ?\(([^()]*)\)/g, (all, inside) => (ASIDE.test(inside) ? '' : all.replace('(', '\u0001').replace(')', '\u0002')))
  }
  text = text
    .replaceAll('\u0001', '(')
    .replaceAll('\u0002', ')')
    .replace(/ ?\u2014 ?| \u2013 /g, ', ')
    .replaceAll('\u2013', '-')
    .replace(/[ ,]+\)/g, ')')
    .replace(/\( +/g, '(')
    .replace(/ +([,.;:])/g, '$1')
    .replace(/,(?:,|(?=\.))+/g, ',')
    .replace(/ {2,}/g, ' ')
  const sentences = []
  let from = 0
  for (const { index } of text.matchAll(/[.!?]["”')]*(?= ["“(]?[\p{Lu}\d]|$)/gu)) {
    const end = index + /^[.!?]["”')]*/.exec(text.slice(index))[0].length
    if (SHORT.test(text.slice(from, index + 1))) continue
    sentences.push(text.slice(from, end).trim())
    from = end
  }
  return sentences
}
