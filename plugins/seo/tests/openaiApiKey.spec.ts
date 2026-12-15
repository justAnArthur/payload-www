import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Config } from 'payload'
import { seoPlugin } from '../src'
import type { SEOPluginConfig } from '../src/types'

// The AI generate button is the one place the resolved key shows in the built config.
const hasGenerateAi = (options: SEOPluginConfig): boolean => {
  const config = seoPlugin({ collections: ['pages'], ...options })({
    collections: [{ slug: 'pages', fields: [] }]
  } as unknown as Config)
  const props = JSON.stringify(config.collections?.[0]?.fields).match(/"hasGenerateAi":(true|false)/)
  if (!props) throw new Error('generate button not found in the built config')
  return props[1] === 'true'
}

describe('openaiApiKey resolution', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('turns AI generation on for a key passed in options', () => {
    vi.stubEnv('OPENAI_API_KEY', undefined)
    expect(hasGenerateAi({ openaiApiKey: 'sk-test' })).toBe(true)
  })

  it('turns AI generation on for a key in OPENAI_API_KEY', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test')
    expect(hasGenerateAi({})).toBe(true)
  })

  it('keeps AI generation off when OPENAI_API_KEY is unset', () => {
    vi.stubEnv('OPENAI_API_KEY', undefined)
    expect(hasGenerateAi({})).toBe(false)
  })

  it.each(['', '   ', '\n\t'])('keeps AI generation off when OPENAI_API_KEY is blank (%j)', (blank) => {
    vi.stubEnv('OPENAI_API_KEY', blank)
    expect(hasGenerateAi({})).toBe(false)
  })

  it.each(['', '   ', '\n\t'])('throws for a blank key passed in options (%j)', (blank) => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test')
    expect(() => hasGenerateAi({ openaiApiKey: blank })).toThrow(/`openaiApiKey` is blank/)
  })

  it('keeps AI generation off for `false`, even with a key in OPENAI_API_KEY', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test')
    expect(hasGenerateAi({ openaiApiKey: false })).toBe(false)
  })

  it('prefers the options key over OPENAI_API_KEY', () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    expect(hasGenerateAi({ openaiApiKey: 'sk-test' })).toBe(true)
  })
})
