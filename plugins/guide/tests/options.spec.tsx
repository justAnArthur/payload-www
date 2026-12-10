import { describe, expect, it } from 'vitest'

import { builtInChapters } from '../src/chapters'
import { BUILT_IN_CHAPTER_IDS } from '../src/constants'
import { resolveChapters } from '../src/chapters/resolve'
import { localize, toGuideLanguage } from '../src/i18n'
import { guidePlugin } from '../src/index'
import { contentPaths, resolveOptions, themeStyle } from '../src/options'
import type { SiteInfo } from '../src/types'

const site: SiteInfo = {
  collections: [{ slug: 'pages', label: 'Pages', drafts: true, translated: true, seo: true, upload: false }],
  globals: [],
  locales: [{ code: 'sk', label: 'SK' }, { code: 'en', label: 'EN' }],
  defaultLocale: 'sk',
  translator: { enabled: true, autoTranslate: true, mode: 'missing', review: true },
  forms: false,
  formSubmissions: false
}

const ids = (options: Parameters<typeof resolveChapters>[1], info: SiteInfo = site) =>
  resolveChapters(builtInChapters, options, info).map(({ id }) => id)

describe('resolveChapters', () => {
  it('shows the built-ins that apply to the site, in order', () => {
    // no upload collection → no media chapter; no forms → no forms chapter
    expect(ids({})).toEqual(['basics', 'site', 'pages', 'publishing', 'translations', 'seo', 'users'])
  })

  it('turns chapters off and forces them on', () => {
    expect(ids({ builtInChapters: { seo: false, forms: true, translations: false } })).toEqual(['basics', 'site', 'pages', 'publishing', 'forms', 'users'])
  })

  it('hides the translations chapter without the translator', () => {
    expect(ids({}, { ...site, translator: { ...site.translator, enabled: false } })).not.toContain('translations')
  })

  it('replaces a built-in chapter in place by id', () => {
    const chapters = resolveChapters(builtInChapters, { chapters: [{ id: 'pages', title: 'Our pages', content: 'x#Y' }] }, site)
    expect(chapters.map(({ id }) => id)).toEqual(['basics', 'site', 'pages', 'publishing', 'translations', 'seo', 'users'])
    expect(chapters[2]).toMatchObject({ title: 'Our pages', builtIn: false })
  })

  it('moves a replacement that gives a position, and keeps a replacement of a disabled chapter off', () => {
    expect(ids({ chapters: [{ id: 'users', title: 'Users', content: 'x#Y', position: 'start' }] })[0]).toBe('users')
    expect(ids({ builtInChapters: { seo: false }, chapters: [{ id: 'seo', title: 'SEO', content: 'x#Y' }] })).not.toContain('seo')
  })

  it('inserts host chapters at their position', () => {
    expect(ids({
      chapters: [
        { id: 'contacts', title: 'Contacts', content: 'x#Y' },
        { id: 'welcome', title: 'Welcome', content: 'x#Y', position: 'start' },
        { id: 'products', title: 'Products', content: 'x#Y', position: { after: 'pages' } },
        { id: 'catalog', title: 'Catalog', content: 'x#Y', position: { before: 'products' } }
      ]
    })).toEqual(['welcome', 'basics', 'site', 'pages', 'catalog', 'products', 'publishing', 'translations', 'seo', 'users', 'contacts'])
  })

  it('places a chapter next to a built-in that this site or reader does not get', () => {
    // no upload collection, so no media chapter: "after media" still lands between pages and publishing
    expect(ids({ chapters: [{ id: 'gallery', title: 'Gallery', content: 'x#Y', position: { after: 'media' } }] }))
      .toEqual(['basics', 'site', 'pages', 'gallery', 'publishing', 'translations', 'seo', 'users'])
  })

  it('lists the built-ins in the order of BUILT_IN_CHAPTER_IDS', () => {
    expect(builtInChapters.map(({ id }) => id)).toEqual([...BUILT_IN_CHAPTER_IDS])
  })
})

describe('resolveOptions', () => {
  it('fills defaults', () => {
    expect(resolveOptions()).toMatchObject({ path: '/guide', navLink: true, label: { en: 'Guide', sk: 'Návod' } })
  })

  it('rejects bad options at startup', () => {
    expect(() => resolveOptions({ path: 'guide' as `/${string}` })).toThrow(/path/)
    expect(() => resolveOptions({ components: { Button: 'x#Y' } as never })).toThrow(/not a primitive/)
    expect(() => resolveOptions({ components: { Callout: '' } })).toThrow(/component path/)
    expect(() => resolveOptions({ theme: { accent: 'red; background: url(x)' } })).toThrow(/theme.accent/)
    expect(() => resolveOptions({ theme: { colour: 'red' } as never })).toThrow(/not a theme token/)
    expect(() => resolveOptions({ chapters: [{ id: 'Has Space', title: 'x', content: 'x#Y' }] })).toThrow(/chapter id/)
    expect(() => resolveOptions({ builtInChapters: { faq: false } as never })).toThrow(/not a built-in chapter/)
  })

  it('rejects duplicate chapter ids and unknown anchors at startup', () => {
    const chapter = { title: 'x', content: 'x#Y' }
    expect(() => resolveOptions({ chapters: [{ id: 'a', ...chapter }, { id: 'a', ...chapter }] })).toThrow(/two chapters have the id "a"/)
    expect(() => resolveOptions({ chapters: [{ id: 'a', ...chapter, position: { after: 'nope' } }] })).toThrow(/"nope"/)
    expect(() => resolveOptions({ chapters: [{ id: 'a', ...chapter, position: { after: 'a' } }] })).toThrow(/relative to "a"/)
    // an anchor must be listed before the chapter that uses it
    expect(() => resolveOptions({ chapters: [{ id: 'a', ...chapter, position: { after: 'b' } }, { id: 'b', ...chapter }] })).toThrow(/"b"/)
    expect(() => resolveOptions({ chapters: [{ id: 'a', ...chapter, position: 'middle' as never }] })).toThrow(/invalid position/)
    expect(() => resolveOptions({ chapters: [{ id: 'b', ...chapter }, { id: 'a', ...chapter, position: { before: 'b' } }, { id: 'c', ...chapter, position: { after: 'forms' } }] })).not.toThrow()
  })

  it('maps the theme to the tokens the stylesheet reads', () => {
    expect(themeStyle({ accent: 'teal', surface: '#fff', radius: '4px', font: 'Inter' })).toEqual({
      '--pg-accent': 'teal',
      '--pg-surface': '#fff',
      '--pg-surface-muted': '#fff',
      '--pg-radius': '4px',
      '--pg-font': 'Inter'
    })
  })

  it('gives the muted surface its own colour, else follows surface', () => {
    expect(themeStyle({ surface: '#fff', surfaceMuted: '#f4f4f5' })).toEqual({ '--pg-surface': '#fff', '--pg-surface-muted': '#f4f4f5' })
    expect(themeStyle({ surfaceMuted: '#f4f4f5' })).toEqual({ '--pg-surface-muted': '#f4f4f5' })
    expect(themeStyle({})).toEqual({})
    expect(() => resolveOptions({ theme: { surfaceMuted: 'red;' } })).toThrow(/theme.surfaceMuted/)
  })

  it('checks the stylesheet option', () => {
    expect(resolveOptions().stylesheet).toBe('all')
    expect(resolveOptions({ stylesheet: 'base' }).stylesheet).toBe('base')
    expect(() => resolveOptions({ stylesheet: 'some' as never })).toThrow(/stylesheet/)
  })

  it('collects component paths from chapter content in every language', () => {
    expect(contentPaths('a#B')).toEqual(['a#B'])
    expect(contentPaths({ en: 'a#En', sk: 'a#Sk' })).toEqual(['a#En', 'a#Sk'])
    expect(contentPaths(<p>hi</p>)).toEqual([])
    expect(contentPaths(() => null)).toEqual([])
  })
})

describe('guidePlugin', () => {
  it('adds the view, nav link, endpoint and import map entries', () => {
    const config = guidePlugin({
      path: '/help',
      components: { Callout: '@/guide#Callout' },
      chapters: [{ id: 'x', title: 'X', content: { en: '@/guide#XEn', sk: '@/guide#XSk' } }]
    })({ admin: { components: { afterNavLinks: ['@/Other#Link'] } } } as never)

    expect(config.admin?.components?.views?.guide).toEqual({ Component: '@justanarthur/payload-plugin-guide/rsc#GuideView', path: '/help' })
    expect(config.admin?.components?.afterNavLinks).toEqual([
      '@/Other#Link',
      { path: '@justanarthur/payload-plugin-guide/client#GuideNavLink', clientProps: { path: '/help', label: { en: 'Guide', sk: 'Návod' } } }
    ])
    expect(Object.values(config.admin?.dependencies ?? {}).map(({ path }) => path)).toEqual(['@/guide#Callout', '@/guide#XEn', '@/guide#XSk'])
    expect(config.endpoints?.map(({ path }) => path)).toEqual(['/guide/assets/:file'])
    expect((config.custom?.guide as { path: string }).path).toBe('/help')
  })

  it('leaves the config alone when disabled, and skips the nav link on request', () => {
    const input = { admin: {} }
    expect(guidePlugin({ disabled: true })(input as never)).toBe(input)
    expect(guidePlugin({ navLink: false })(input as never).admin?.components?.afterNavLinks).toEqual([])
  })
})

describe('i18n', () => {
  it('falls back to English', () => {
    expect(toGuideLanguage('sk')).toBe('sk')
    expect(toGuideLanguage('de')).toBe('en')
    expect(localize({ en: 'Guide', sk: 'Návod' }, 'de')).toBe('Guide')
    expect(localize('Same', 'sk')).toBe('Same')
  })
})
