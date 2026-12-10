import { isGuideLanguage, withBaseLanguages } from './i18n'
import type { GuideLanguage, GuideLanguageSource } from './types'

export type LanguageInputs = {
  /** What the guide follows: `options.language`. */
  source: GuideLanguageSource
  /** The content locale selected in the admin (`req.locale`), when the config is localized. */
  contentLocale?: string
  /** `localization.defaultLocale`, when the config is localized. */
  defaultLocale?: string
  /** The admin UI language (`req.i18n.language`). */
  adminLanguage: string
}

/**
 * The languages to try, best first, without repeats. A code with a region (`sk-SK`) is followed by
 * its base language (`sk`).
 * - `'contentLocale'`: the selected content locale, the default content locale, the admin language, English;
 * - `'adminLanguage'`: the admin language, English.
 */
export const languagePreference = ({ source, contentLocale, defaultLocale, adminLanguage }: LanguageInputs): string[] => {
  const order = source === 'contentLocale' ? [contentLocale, defaultLocale, adminLanguage, 'en'] : [adminLanguage, 'en']
  return withBaseLanguages(order.filter((code): code is string => Boolean(code)))
}

/** The first language in `preference` the built-in chapters are written in. `en` when none is. */
export const pickGuideLanguage = (preference: readonly string[]): GuideLanguage =>
  withBaseLanguages(preference).find(isGuideLanguage) ?? 'en'
