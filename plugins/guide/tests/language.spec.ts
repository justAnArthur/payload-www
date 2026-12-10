import { describe, expect, it } from 'vitest'

import { localize } from '../src/i18n'
import { languagePreference, pickGuideLanguage } from '../src/language'

// Infinity Forwarding: content locales sk (default), cs, de, en; admin languages sk and en
const infinity = { source: 'contentLocale' as const, defaultLocale: 'sk' }
const guideLanguage = (inputs: Parameters<typeof languagePreference>[0]) => pickGuideLanguage(languagePreference(inputs))

describe('languagePreference', () => {
  it('orders the selected locale, the default locale, the admin language and English', () => {
    expect(languagePreference({ ...infinity, contentLocale: 'cs', adminLanguage: 'de' })).toEqual(['cs', 'sk', 'de', 'en'])
  })

  it('drops repeats and missing values', () => {
    expect(languagePreference({ ...infinity, contentLocale: 'sk', adminLanguage: 'en' })).toEqual(['sk', 'en'])
    expect(languagePreference({ source: 'contentLocale', adminLanguage: 'sk' })).toEqual(['sk', 'en'])
  })

  it('follows a region-tagged code with its base language', () => {
    expect(languagePreference({ source: 'contentLocale', contentLocale: 'sk-SK', defaultLocale: 'cs-CZ', adminLanguage: 'en-US' }))
      .toEqual(['sk-SK', 'sk', 'cs-CZ', 'cs', 'en-US', 'en'])
  })

  it('follows only the admin language with `adminLanguage`', () => {
    expect(languagePreference({ ...infinity, source: 'adminLanguage', contentLocale: 'sk', adminLanguage: 'de' })).toEqual(['de', 'en'])
  })
})

describe('guide language', () => {
  it('1. uses the selected content locale when the guide has it', () => {
    expect(guideLanguage({ ...infinity, contentLocale: 'sk', adminLanguage: 'en' })).toBe('sk')
    expect(guideLanguage({ ...infinity, contentLocale: 'en', adminLanguage: 'sk' })).toBe('en')
  })

  it('2. falls back to the default content locale', () => {
    expect(guideLanguage({ ...infinity, contentLocale: 'cs', adminLanguage: 'en' })).toBe('sk')
    expect(guideLanguage({ ...infinity, contentLocale: 'de', adminLanguage: 'en' })).toBe('sk')
  })

  it('3. falls back to the admin language when neither locale has built-in texts', () => {
    expect(guideLanguage({ source: 'contentLocale', contentLocale: 'de', defaultLocale: 'cs', adminLanguage: 'sk' })).toBe('sk')
  })

  it('3. uses the admin language when the config is not localized', () => {
    expect(guideLanguage({ source: 'contentLocale', adminLanguage: 'sk' })).toBe('sk')
  })

  it('4. falls back to English', () => {
    expect(guideLanguage({ source: 'contentLocale', contentLocale: 'de', defaultLocale: 'cs', adminLanguage: 'uk' })).toBe('en')
  })

  it('matches region-tagged codes by their base language at every step', () => {
    expect(guideLanguage({ source: 'contentLocale', contentLocale: 'sk-SK', defaultLocale: 'en-US', adminLanguage: 'en' })).toBe('sk')
    expect(guideLanguage({ source: 'contentLocale', contentLocale: 'de-AT', defaultLocale: 'sk-SK', adminLanguage: 'en' })).toBe('sk')
    expect(guideLanguage({ source: 'contentLocale', contentLocale: 'de-AT', defaultLocale: 'cs-CZ', adminLanguage: 'sk-SK' })).toBe('sk')
    expect(guideLanguage({ source: 'adminLanguage', adminLanguage: 'sk-SK' })).toBe('sk')
    expect(pickGuideLanguage(['en-US'])).toBe('en')
  })

  it('with `adminLanguage`, ignores the content locales', () => {
    expect(guideLanguage({ ...infinity, source: 'adminLanguage', contentLocale: 'sk', adminLanguage: 'en' })).toBe('en')
    expect(guideLanguage({ ...infinity, source: 'adminLanguage', contentLocale: 'en', adminLanguage: 'sk' })).toBe('sk')
    expect(guideLanguage({ ...infinity, source: 'adminLanguage', contentLocale: 'sk', adminLanguage: 'de' })).toBe('en')
  })
})

describe('localize', () => {
  const label = { en: 'Guide', sk: 'Návod', cs: 'Návod (cs)' }

  it('takes the first language the text has', () => {
    expect(localize(label, ['cs', 'sk', 'en'])).toBe('Návod (cs)')
    expect(localize(label, ['de', 'sk', 'en'])).toBe('Návod')
    expect(localize(label, 'sk')).toBe('Návod')
  })

  it('tries the base language of a region-tagged code, after the code itself', () => {
    expect(localize(label, ['cs-CZ', 'en'])).toBe('Návod (cs)')
    expect(localize(label, 'sk-SK')).toBe('Návod')
    expect(localize({ en: 'Guide', 'en-GB': 'Guide (GB)' }, ['en-GB'])).toBe('Guide (GB)')
  })

  it('falls back to English, and leaves a single text alone', () => {
    expect(localize(label, ['de', 'uk'])).toBe('Guide')
    expect(localize('Same', ['sk'])).toBe('Same')
  })
})
