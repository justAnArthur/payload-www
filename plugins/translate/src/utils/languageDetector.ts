/** returns the language a target text is written in when that is not the expected locale, else null */
export type WrongLanguageCheck = (text: string, expectedLocale: string) => string | null

// pairs the detector confuses most; they need a clearer lead before a text counts as foreign
export const CLOSE_PAIRS = new Set(['cs|sk', 'sk|cs', 'es|pt', 'pt|es', 'es|it', 'it|es', 'nl|de', 'de|nl'])

const MIN_LENGTH = 40
const MIN_WORDS = 5
const MARGIN = 0.03
const CLOSE_MARGIN = 0.06
const SHORT_LENGTH = 80
const SHORT_EXTRA_MARGIN = 0.03

const base = (locale: string) => locale.split(/[-_]/)[0].toLowerCase()

// emails, urls, numbers and slashed or hyphenated loanwords (check-in/out, e-mail) say nothing about the language
const stripNonWords = (text: string) =>
  text
    .replace(/\S+@\S+|https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/\S*[/\d]\S*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** addresses, contact blocks and bullet-like copy: several short lines rather than prose */
const looksLikeList = (text: string) => {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  if (lines.length < 3) return false
  const lengths = lines.map((line) => line.length).sort((a, b) => a - b)
  return lengths[Math.floor(lengths.length / 2)] < MIN_LENGTH
}

let eldModule: Promise<typeof import('eld/small')> | undefined

/**
 * properties every array inherits and `for…in` visits. eld 2.1.0 walks arrays with `for…in`, so any
 * such property breaks it with an opaque `TypeError`; drizzle-kit 0.31.7 adds
 * `Array.prototype.random`, so this is the case whenever drizzle-kit is loaded (`next dev` with
 * push, `payload migrate:create`, migrations). see https://github.com/justAnArthur/payload-www/issues/47
 */
const enumerableArrayProperties = () => {
  const keys: string[] = []
  for (const key in []) keys.push(key)
  return keys
}

export const ARRAY_PROTOTYPE_POLLUTED_MESSAGE = (keys: string[]) =>
  `Language detection can't run: something in this process added enumerable ${keys.map((key) => `Array.prototype.${key}`).join(', ')}, which breaks eld (the detector walks arrays with for…in). drizzle-kit adds Array.prototype.random; it is loaded by \`next dev\` with push, \`payload migrate:create\` and migrations. Set \`languageDetection: false\` in translator() where that happens, or see https://github.com/justAnArthur/payload-www/issues/47`

/**
 * lazily loads eld's small n-gram database, limited to the configured locales. thresholds were tuned
 * on real site copy: no false positives on ~4900 paragraphs, ~99% of misplaced ones caught.
 *
 * the subset is set per call: eld keeps global state, so the first caller's locale list
 * would otherwise decide what every later caller can detect.
 */
export const loadWrongLanguageCheck = (locales: string[]): Promise<WrongLanguageCheck | null> => {
  eldModule ??= import('eld/small')

  return eldModule
    .then(({ eld }) => {
      const languages = [...new Set(locales.map(base))]
      eld.setLanguageSubset(languages)

      return (text: string, expectedLocale: string) => {
        const polluted = enumerableArrayProperties()
        if (polluted.length) throw new Error(ARRAY_PROTOTYPE_POLLUTED_MESSAGE(polluted))

        const expected = base(expectedLocale)
        if (looksLikeList(text)) return null

        const normalized = stripNonWords(text)
        if (normalized.length < MIN_LENGTH || normalized.split(' ').length < MIN_WORDS) return null

        const result = eld.detect(normalized.slice(0, 1000))
        if (!result.language || result.language === expected || !result.isReliable()) return null

        const scores = result.getScores()
        const lead = (scores[result.language] ?? 0) - (scores[expected] ?? 0)

        // short copy mixes in loanwords more easily, so it needs a clearer lead
        const margin = (CLOSE_PAIRS.has(`${expected}|${result.language}`) ? CLOSE_MARGIN : MARGIN) +
          (normalized.length < SHORT_LENGTH ? SHORT_EXTRA_MARGIN : 0)

        return lead >= margin ? result.language : null
      }
    })
    .catch(() => null)
}
