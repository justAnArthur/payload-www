import { isValidElement } from 'react'

import type { GuideLanguage, Localized } from './types'

export const GUIDE_LANGUAGES: readonly GuideLanguage[] = ['en', 'sk']

export const isGuideLanguage = (code: string): code is GuideLanguage => (GUIDE_LANGUAGES as readonly string[]).includes(code)

/** Each code followed by its base language when it has a region or script subtag (`en-US` → `en-US`, `en`), without repeats. */
export const withBaseLanguages = (codes: readonly string[]): string[] =>
  [...new Set(codes.flatMap((code) => [code, code.split(/[-_]/)[0] ?? code]).filter(Boolean))]

const isLanguageMap = <T>(value: Localized<T>): value is { en: T } & Partial<Record<string, T>> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !isValidElement(value) &&
  'en' in value

/** The value for the first of `languages` it has (`en-US` also tries `en`), else its English one. */
export const localize = <T>(value: Localized<T>, languages: string | readonly string[]): T => {
  if (!isLanguageMap(value)) return value
  const found = withBaseLanguages(typeof languages === 'string' ? [languages] : languages).find((code) => value[code] !== undefined)
  return found ? (value[found] as T) : value.en
}

export const strings = {
  en: {
    label: 'Guide',
    intro: 'How to edit this website: finding your way around the admin, editing pages, images, publishing and translations.',
    contents: 'Contents',
    figureMissing: 'Screenshot not available yet.'
  },
  sk: {
    label: 'Návod',
    intro: 'Ako upravovať tento web: orientácia v administrácii, úprava stránok, obrázky, zverejňovanie a preklady.',
    contents: 'Obsah',
    figureMissing: 'Snímka obrazovky zatiaľ nie je k dispozícii.'
  }
} satisfies Record<GuideLanguage, Record<string, string>>
