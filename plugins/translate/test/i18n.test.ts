import { describe, expect, it } from 'bun:test'

import { translations } from '../src/i18n-translations'

const keys = (language: keyof typeof translations) => Object.keys(translations[language]['plugin-translator']).sort()

describe('admin translations', () => {
  it('ships Slovak', () => {
    expect(Object.keys(translations)).toContain('sk')
  })

  // a key missing in a language shows up raw in that admin (`plugin-translator:resolver_openai_buttonLabel`)
  for (const language of Object.keys(translations) as (keyof typeof translations)[]) {
    it(`${language} has exactly the keys en has, none of them blank`, () => {
      expect(keys(language)).toEqual(keys('en'))
      for (const [key, value] of Object.entries(translations[language]['plugin-translator'])) {
        expect(typeof value === 'string' && value.trim() !== '', `${language}.${key}`).toBe(true)
      }
    })
  }
})
