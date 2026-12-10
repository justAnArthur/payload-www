import { isValidElement } from 'react'

import type { GuideLanguage, Localized } from './types'

export const GUIDE_LANGUAGES: readonly GuideLanguage[] = ['en', 'sk']

export const toGuideLanguage = (language: string): GuideLanguage =>
  (GUIDE_LANGUAGES as readonly string[]).includes(language) ? (language as GuideLanguage) : 'en'

const isLanguageMap = <T>(value: Localized<T>): value is { en: T } & Partial<Record<string, T>> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !isValidElement(value) &&
  'en' in value

/** The value for `language`, else its English one. */
export const localize = <T>(value: Localized<T>, language: string): T =>
  isLanguageMap(value) ? (value[language] ?? value.en) : value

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
