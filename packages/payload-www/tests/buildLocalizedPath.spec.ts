import { describe, expect, it } from 'vitest'

import { slugToPath } from '../src/render/metadata/slug'
import {
  buildAlternates,
  buildLocalizedPath,
  buildLocalizedPaths,
  resolvePagePathPrefix,
  type RoutingConfig
} from '../src/render/pages/utils/buildLocalizedPath'

const routing = {
  locales: ['en', 'sk', 'cs'],
  defaultLocale: 'en',
  localePrefix: 'as-needed'
} as unknown as RoutingConfig

const siteUrl = 'https://www.camasys.com'

describe('metadata/slugToPath', () => {
  it('turns the nesting divider into path separators', () => {
    expect(slugToPath('products_self-service-portal')).toBe('products/self-service-portal')
    expect(slugToPath('a_b_c')).toBe('a/b/c')
  })

  it('leaves a flat slug and empty input alone', () => {
    expect(slugToPath('pricing')).toBe('pricing')
    expect(slugToPath('')).toBe('')
    expect(slugToPath(undefined)).toBe('')
  })
})

describe('buildLocalizedPath', () => {
  it('splits a nested slug instead of emitting the stored form', () => {
    expect(buildLocalizedPath('en', undefined, 'products_online-reservations', { routing }))
      .toBe('/products/online-reservations')
    expect(buildLocalizedPath('sk', undefined, 'produkty_samoobsluzny-portal', { routing }))
      .toBe('/sk/produkty/samoobsluzny-portal')
  })

  it('omits the prefix for the default locale under as-needed', () => {
    expect(buildLocalizedPath('en', undefined, 'pricing', { routing })).toBe('/pricing')
    expect(buildLocalizedPath('cs', undefined, 'ceny', { routing })).toBe('/cs/ceny')
  })

  it('keeps the collection prefix ahead of the slug', () => {
    expect(buildLocalizedPath('cs', 'posts', 'nejaky-clanek', { routing }))
      .toBe('/cs/posts/nejaky-clanek')
  })

  it('yields the bare locale root for a blank slug', () => {
    expect(buildLocalizedPath('en', undefined, '', { routing })).toBe('')
    expect(buildLocalizedPath('cs', undefined, '', { routing })).toBe('/cs')
  })
})

describe('buildLocalizedPaths', () => {
  it('drops locales the doc is not translated into', () => {
    const paths = buildLocalizedPaths({ en: 'some-post', sk: null }, 'posts', { routing })

    // without the guard sk collapsed onto the collection listing url
    expect(paths).toEqual({ en: '/posts/some-post' })
    expect(paths.sk).toBeUndefined()
    expect(paths.cs).toBeUndefined()
  })

  const allLocales = { routing, homeLocales: routing.locales }

  it('keeps every locale on the home page, where a blank slug is legitimate', () => {
    const paths = buildLocalizedPaths({ en: '', sk: '', cs: '' }, undefined, allLocales)

    expect(paths).toEqual({ en: '', sk: '/sk', cs: '/cs' })
  })

  it('keeps the home page at every locale root it serves, ones it stores no slug for included', () => {
    expect(buildLocalizedPaths({ en: '', sk: null }, undefined, allLocales))
      .toEqual({ en: '', sk: '/sk', cs: '/cs' })
  })

  it('gives a blank slug no path in a locale whose root serves another document', () => {
    expect(buildLocalizedPaths({ en: '', sk: null }, undefined, { routing, homeLocales: ['en'] }))
      .toEqual({ en: '' })
  })

  // an sk-default site with a page written only in English: no sk slug does not make it the home page
  it('gives a page missing from the default locale no default-locale path', () => {
    const skRouting = { locales: ['sk', 'en'], defaultLocale: 'sk', localePrefix: 'as-needed' } as unknown as RoutingConfig

    expect(buildLocalizedPaths({ en: 'careers' }, undefined, { routing: skRouting })).toEqual({ en: '/en/careers' })
    expect(buildLocalizedPaths({ sk: null, en: 'careers' }, undefined, { routing: skRouting })).toEqual({ en: '/en/careers' })
  })
})

describe('buildAlternates', () => {
  it('builds absolute urls with x-default pinned to the default locale', () => {
    const { languages, canonical } = buildAlternates(
      'cs', { en: 'about_us', sk: 'o_nas', cs: 'o_nas-cs' }, undefined, { routing, siteUrl }
    )

    expect(canonical).toBe('https://www.camasys.com/cs/o/nas-cs')
    expect(languages).toEqual({
      en: 'https://www.camasys.com/about/us',
      sk: 'https://www.camasys.com/sk/o/nas',
      cs: 'https://www.camasys.com/cs/o/nas-cs',
      'x-default': 'https://www.camasys.com/about/us'
    })
  })

  it('emits no alternate and no canonical for a locale the doc is not in', () => {
    const { languages, canonical } = buildAlternates(
      'sk', { en: 'some-post', sk: null }, 'posts', { routing, siteUrl }
    )

    // it used to canonicalise onto the collection listing, /sk/posts
    expect(canonical).toBeUndefined()
    expect(languages.sk).toBeUndefined()
    expect(languages.en).toBe('https://www.camasys.com/posts/some-post')
  })

  it('canonicalises the home page to the bare site url', () => {
    const { canonical, languages } = buildAlternates(
      'en', { en: '', sk: '', cs: '' }, undefined, { routing, siteUrl, homeLocales: routing.locales }
    )

    expect(canonical).toBe('https://www.camasys.com')
    expect(languages.cs).toBe('https://www.camasys.com/cs')
  })
})

describe('localized pagePathPrefix', () => {
  const prefix = { en: 'posts', sk: 'prispevky' }

  it('resolves per locale and falls back to the default locale', () => {
    expect(resolvePagePathPrefix(prefix, 'sk', routing)).toBe('prispevky')
    expect(resolvePagePathPrefix(prefix, 'cs', routing)).toBe('posts')
    expect(resolvePagePathPrefix('posts', 'sk', routing)).toBe('posts')
    expect(resolvePagePathPrefix(undefined, 'sk', routing)).toBeUndefined()
  })

  it('uses each locale segment when building a path', () => {
    expect(buildLocalizedPath('sk', prefix, 'nejaky-clanek', { routing }))
      .toBe('/sk/prispevky/nejaky-clanek')
    expect(buildLocalizedPath('en', prefix, 'some-post', { routing }))
      .toBe('/posts/some-post')
  })

  it('gives hreflang alternates the segment each locale actually serves', () => {
    const { languages, canonical } = buildAlternates(
      'sk', { en: 'some-post', sk: 'nejaky-clanek' }, prefix, { routing, siteUrl }
    )

    expect(canonical).toBe('https://www.camasys.com/sk/prispevky/nejaky-clanek')
    expect(languages.en).toBe('https://www.camasys.com/posts/some-post')
    expect(languages.sk).toBe('https://www.camasys.com/sk/prispevky/nejaky-clanek')
  })

  it('still accepts a plain string for every locale', () => {
    expect(buildLocalizedPaths({ en: 'a', sk: 'b' }, 'posts', { routing }))
      .toEqual({ en: '/posts/a', sk: '/sk/posts/b' })
  })
})
