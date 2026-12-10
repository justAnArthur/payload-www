import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { seoPlugin } from '../src'
import { translations } from '../src/translations'

type Language = keyof typeof translations
const keys = (language: Language) => Object.keys(translations[language]['plugin-seo'] as Record<string, unknown>).sort()

// Languages with every key. A missing key shows up raw in that admin (`plugin-seo:metaTitleLabel`).
// The other languages predate most keys; adding one here once it is complete keeps it complete.
const COMPLETE: Language[] = ['en', 'sk']

describe('admin translations', () => {
  for (const language of COMPLETE) {
    it(`${language} has exactly the keys en has, none of them blank`, () => {
      expect(keys(language)).toEqual(keys('en'))
      for (const [key, value] of Object.entries(translations[language]['plugin-seo'] as Record<string, unknown>)) {
        expect(typeof value === 'string' && value.trim() !== '', `${language}.${key}`).toBe(true)
      }
    })
  }

  it('has no key in any language that en lacks', () => {
    const known = new Set(keys('en'))
    for (const language of Object.keys(translations) as Language[]) {
      expect(keys(language).filter((key) => !known.has(key)), language).toEqual([])
    }
  })

  it('keeps every placeholder of the en text', () => {
    const en = translations.en['plugin-seo'] as Record<string, string>
    for (const language of Object.keys(translations) as Language[]) {
      for (const [key, value] of Object.entries(translations[language]['plugin-seo'] as Record<string, string>)) {
        const placeholders = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map(([, name]) => name).sort()
        expect(placeholders(value), `${language}.${key}`).toEqual(placeholders(en[key]))
      }
    }
  })

  it('fills keys a language lacks with English, so no admin sees a raw key', () => {
    const config = seoPlugin()({ i18n: { supportedLanguages: { hu: {} } } } as unknown as Config)
    const merged = config.i18n?.translations as Record<string, { 'plugin-seo': Record<string, string> }>
    const en = translations.en['plugin-seo'] as Record<string, string>
    for (const language of ['de', 'hu']) {
      expect(Object.keys(merged[language]['plugin-seo']).sort(), language).toEqual(keys('en'))
    }
    expect(merged.de['plugin-seo'].metaTitleLabel).toBe(en.metaTitleLabel)
    expect(merged.de['plugin-seo'].preview).toBe((translations.de['plugin-seo'] as Record<string, string>).preview)
  })
})
