import { describe, expect, it } from 'vitest'

import { readSiteInfo } from '../src/siteInfo'

const translate = (label: unknown, fallback: string) => {
  if (typeof label === 'string') return label
  if (label && typeof label === 'object') return (label as Record<string, string>).sk ?? fallback
  return fallback
}

const baseConfig = {
  collections: [
    {
      slug: 'pages',
      labels: { plural: { en: 'Pages', sk: 'Stránky' } },
      versions: { drafts: true },
      fields: [{ type: 'tabs', tabs: [{ label: 'Content', fields: [] }, { label: 'SEO', fields: [{ name: 'meta', type: 'group' }] }] }]
    },
    { slug: 'media', labels: { plural: 'Media' }, upload: true, fields: [] },
    { slug: 'secrets', labels: { plural: 'Secrets' }, admin: { hidden: true }, fields: [] },
    { slug: 'payload-jobs', fields: [] },
    { slug: 'form-submissions', admin: { group: 'Forms' }, fields: [{ name: 'hero', type: 'group', fields: [{ name: 'meta', type: 'text' }] }] }
  ],
  globals: [
    { slug: 'header', label: 'Header', versions: { drafts: true }, fields: [] },
    { slug: 'footer', fields: [{ type: 'row', fields: [{ name: 'meta', type: 'group' }] }] }
  ],
  localization: {
    defaultLocale: 'sk',
    locales: [{ code: 'sk', label: { sk: 'Slovenčina' } }, { code: 'en', label: 'English' }]
  },
  custom: { translator: { collections: ['pages'], globals: ['header'], resolvers: [], autoTranslateMode: 'all' } },
  admin: { user: 'users' }
}

const read = (overrides: Record<string, unknown> = {}) =>
  readSiteInfo({ ...baseConfig, ...overrides } as unknown as Parameters<typeof readSiteInfo>[0], translate)

describe('readSiteInfo', () => {
  it('lists visible collections with their admin labels and features', () => {
    const site = read()
    expect(site.collections.map(({ slug }) => slug)).toEqual(['pages', 'media', 'form-submissions'])
    expect(site.collections[0]).toEqual({ slug: 'pages', label: 'Stránky', drafts: true, translated: true, seo: true, upload: false })
    expect(site.collections[1]).toMatchObject({ label: 'Media', upload: true, drafts: false, translated: false, seo: false })
    expect(site.collections[2]).toMatchObject({ label: 'Form submissions', group: 'Forms', seo: false })
  })

  it('reads globals, finding `meta` inside layout fields only', () => {
    const site = read()
    expect(site.globals).toEqual([
      { slug: 'header', label: 'Header', drafts: true, translated: true, seo: false, upload: false },
      { slug: 'footer', label: 'Footer', drafts: false, translated: false, seo: true, upload: false }
    ])
  })

  it('reads locales, the default locale and the translator', () => {
    const site = read()
    expect(site.locales).toEqual([{ code: 'sk', label: 'Slovenčina' }, { code: 'en', label: 'English' }])
    expect(site.defaultLocale).toBe('sk')
    expect(site.translator).toEqual({ enabled: true, autoTranslate: true, mode: 'all', review: true })
    expect(site.userCollection).toBe('users')
    expect(site.forms).toBe(false)
    expect(site.formSubmissions).toBe(true)
  })

  it('treats the translator as off without it, when disabled, or with one locale', () => {
    expect(read({ custom: {} }).translator.enabled).toBe(false)
    expect(read({ custom: { translator: { ...baseConfig.custom.translator, disabled: true } } }).collections[0].translated).toBe(false)
    const single = read({ localization: { defaultLocale: 'sk', locales: [{ code: 'sk', label: 'SK' }] } })
    expect(single.translator.enabled).toBe(false)
  })

  it('works without localization', () => {
    const site = read({ localization: false })
    expect(site.locales).toEqual([])
    expect(site.defaultLocale).toBeUndefined()
  })

  it('lists only what the caller lets the reader see, and drops chapters that depend on the rest', () => {
    const config = baseConfig as unknown as Parameters<typeof readSiteInfo>[0]
    const readable = new Set(['collection:pages', 'global:footer'])
    const site = readSiteInfo(config, translate, ({ kind, slug }) => readable.has(`${kind}:${slug}`))
    expect(site.collections.map(({ slug }) => slug)).toEqual(['pages'])
    expect(site.globals.map(({ slug }) => slug)).toEqual(['footer'])
    expect(site.formSubmissions).toBe(false)
  })

  it('never lists Payload internals, even when the filter allows everything', () => {
    const site = readSiteInfo(baseConfig as unknown as Parameters<typeof readSiteInfo>[0], translate, () => true)
    expect(site.collections.map(({ slug }) => slug)).toEqual(['pages', 'media', 'secrets', 'form-submissions'])
  })
})
