import { beforeAll, describe, expect, it, vi } from 'vitest'
import { fakeLocalizedFind, type LocalizedDoc } from './fakeLocalizedFind'

vi.mock('server-only', () => ({}))
const { cacheTag } = vi.hoisted(() => ({ cacheTag: vi.fn() }))
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag }))
vi.mock('next/root-params', () => ({ locale: undefined }))
vi.mock('next-intl', () => ({ NextIntlClientProvider: () => null }))
vi.mock('next-intl/server', () => ({ setRequestLocale: () => {} }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  }
}))
vi.mock('@justanarthur/payload-plugin-seo/next-metadata', () => ({
  createSiteDefaults: async () => ({}),
  generateMeta: async () => ({})
}))
vi.mock('@justanarthur/payload-plugin-seo/root-jsonld', () => ({ RootJsonLd: () => null }))
// renders the document it was handed, so a page test can tell which document was found
vi.mock('../src/render/renderWWWModule', () => ({ renderWWWDataModule: (doc: unknown) => doc }))

type Doc = LocalizedDoc

const docs: Doc[] = [
  { id: 1, slugs: { en: '', sk: '', cs: '' } },
  { id: 2, slugs: { en: 'about', sk: 'o-nas', cs: 'o-nas-cs' } },
  // written only in English: no page in sk or cs, and never the home page
  { id: 3, slugs: { en: 'careers', sk: null } }
]

const { find: findDocs, findByID } = fakeLocalizedFind(docs)
const find = vi.fn(findDocs)

// one config for the whole file, so a test can switch localization off
const payloadConfig: { localization?: { localeCodes: string[]; defaultLocale: string } } & Record<string, unknown> = {
  collections: [],
  globals: [],
  localization: { localeCodes: ['en', 'sk', 'cs'], defaultLocale: 'en' },
  custom: { payloadRevalidate: { lists: {}, options: {} } }
}

vi.mock('payload', () => ({
  getPayload: async () => ({ config: payloadConfig, find, findByID })
}))

const { createCollectionPageExports } = await import('../src/render/pages/createCollectionPageExports')
const { createRootLayoutExports } = await import('../src/render/pages/createRootLayoutExports')
const { queryHomeDocs, seedPayloadCache } = await import('../src/render/metadata/query')
const { narrowRouting, resolveRouting } = await import('../src/render/pages/utils/resolveRouting')
const { buildLocalizedPath } = await import('../src/render/pages/utils/buildLocalizedPath')
const { linkHref } = await import('../src/render/pages/utils/linkHref')

// the superset every deployment's payload `localization` knows
const routing = { locales: ['en', 'sk', 'cs'], defaultLocale: 'en', localePrefix: 'as-needed' } as never

// this deployment serves sk (its default) and en; cs is off
const resolveLocales = async () => ({ locales: ['sk', 'en'], defaultLocale: 'sk' })

const siteUrl = 'https://example.com'

function pageExports(args: { resolveLocales?: typeof resolveLocales; prerenderLocales?: string[] } = {}) {
  return createCollectionPageExports(
    { _payloadConfig: Promise.resolve({} as never), importMap: {} as never, routing, slugShape: 'catch-all', ...args },
    { getServerSideURL: () => siteUrl }
  )
}

function layoutExports(args: { resolveLocales?: typeof resolveLocales } = {}) {
  return createRootLayoutExports({ _payloadConfig: Promise.resolve({} as never), importMap: {} as never, routing, ...args })
}

const pageProps = (locale: string, slug: string[] = []) => ({ params: Promise.resolve({ locale, slug }) })

beforeAll(() => {
  seedPayloadCache({ config: Promise.resolve({} as never) })
})

describe('narrowRouting', () => {
  it('narrows to the runtime locales and default', () => {
    expect(narrowRouting(routing, { locales: ['sk', 'en'], defaultLocale: 'sk' }))
      .toMatchObject({ locales: ['sk', 'en'], defaultLocale: 'sk', localePrefix: 'as-needed' })
  })

  it('drops locales the static routing does not know, and duplicates', () => {
    expect(narrowRouting(routing, { locales: ['de', 'cs', 'cs'] }).locales).toEqual(['cs'])
  })

  it('falls back to the static default, then the first enabled locale, for a missing or disabled default', () => {
    expect(narrowRouting(routing, { locales: ['sk', 'en'] }).defaultLocale).toBe('en')
    expect(narrowRouting(routing, { locales: ['sk', 'cs'], defaultLocale: 'en' }).defaultLocale).toBe('sk')
  })

  it('keeps the full routing when nothing valid is enabled', () => {
    expect(narrowRouting(routing, null)).toBe(routing)
    expect(narrowRouting(routing, { locales: [] })).toBe(routing)
    expect(narrowRouting(routing, { locales: ['de'] })).toBe(routing)
  })

  it('resolves to the static routing itself without a resolver', async () => {
    expect(await resolveRouting(routing)).toBe(routing)
  })
})

describe('createCollectionPageExports with resolveLocales', () => {
  it('enumerates static params for enabled locales only', async () => {
    const entries = await pageExports({ resolveLocales }).generateStaticParams({ params: {} })

    expect(new Set(entries.map((entry) => entry.locale))).toEqual(new Set(['sk', 'en']))
    expect(entries).toContainEqual({ locale: 'sk', slug: ['o-nas'] })
  })

  it('intersects prerenderLocales with the enabled locales', async () => {
    const entries = await pageExports({ resolveLocales, prerenderLocales: ['cs', 'sk'] }).generateStaticParams({ params: {} })

    expect(new Set(entries.map((entry) => entry.locale))).toEqual(new Set(['sk']))
  })

  it('404s a locale that is known but not enabled', async () => {
    await expect(pageExports({ resolveLocales }).default(pageProps('cs', ['o-nas-cs']))).rejects.toThrow('NEXT_NOT_FOUND')
    await expect(pageExports({ resolveLocales }).default(pageProps('sk', ['o-nas']))).resolves.toBeTruthy()
  })

  it('returns no metadata for a disabled locale', async () => {
    expect(await pageExports({ resolveLocales }).generateMetadata(pageProps('cs', ['o-nas-cs']))).toEqual({})
  })

  it('lists only enabled locales in alternates, with the runtime default unprefixed', async () => {
    const { alternates } = await pageExports({ resolveLocales }).generateMetadata(pageProps('en', ['about'])) as {
      alternates: { canonical: string; languages: Record<string, string> }
    }

    expect(alternates.canonical).toBe(`${siteUrl}/en/about`)
    expect(alternates.languages).toEqual({
      sk: `${siteUrl}/o-nas`,
      en: `${siteUrl}/en/about`,
      'x-default': `${siteUrl}/o-nas`
    })
  })

  it('builds the sitemap in the runtime default locale', async () => {
    find.mockClear()
    const sitemap = await pageExports({ resolveLocales }).generateSitemap()

    // one listing scan, not one per served locale: the alternates carry the other locales' urls
    expect(find.mock.calls.filter(([args]) => !args.where)).toEqual([[expect.objectContaining({ locale: 'sk' })]])

    // one entry per page per served locale, each carrying the page's full alternates
    expect(sitemap.map((entry) => entry.url)).toEqual([
      siteUrl, `${siteUrl}/en`, `${siteUrl}/o-nas`, `${siteUrl}/en/about`, `${siteUrl}/en/careers`
    ])
    const about = { sk: `${siteUrl}/o-nas`, en: `${siteUrl}/en/about`, 'x-default': `${siteUrl}/o-nas` }
    expect(sitemap[2].alternates?.languages).toEqual(about)
    expect(sitemap[3].alternates?.languages).toEqual(about)
  })

  // the sk site's sitemap listed "/" once per English-only page: a missing sk slug read as the home page
  it('lists a page missing from the default locale at its own url, not the home page', async () => {
    const sitemap = await pageExports({ resolveLocales }).generateSitemap()

    expect(sitemap.filter((entry) => entry.url === siteUrl)).toHaveLength(1)
    expect(sitemap.find((entry) => entry.url === `${siteUrl}/en/careers`)?.alternates?.languages)
      .toEqual({ en: `${siteUrl}/en/careers` })
    // only the home page's own entries name the site root
    expect(sitemap.filter((entry) => Object.values(entry.alternates?.languages ?? {}).includes(siteUrl)).map((entry) => entry.url))
      .toEqual([siteUrl, `${siteUrl}/en`])
  })

  it('leaves a page out of the listing of a locale it has no slug in', async () => {
    const { listDocs, findDoc } = pageExports({ resolveLocales }).generateSitemap

    expect((await listDocs('sk')).map((entry) => entry.doc.id)).toEqual([1, 2])
    expect((await listDocs('en')).map((entry) => entry.url)).toContain(`${siteUrl}/en/careers`)
    expect(await findDoc('/')).toMatchObject({ doc: { id: 1 } })
    expect(await findDoc('/en/careers')).toMatchObject({ doc: { id: 3 }, url: `${siteUrl}/en/careers` })
  })

  it('gives an English-only page en alternates only', async () => {
    const { alternates } = await pageExports({ resolveLocales }).generateMetadata(pageProps('en', ['careers'])) as {
      alternates: { canonical: string; languages: Record<string, string> }
    }

    expect(alternates).toEqual({ canonical: `${siteUrl}/en/careers`, languages: { en: `${siteUrl}/en/careers` } })
  })

  it('keeps the full static routing without the option', async () => {
    const entries = await pageExports().generateStaticParams({ params: {} })
    expect(new Set(entries.map((entry) => entry.locale))).toEqual(new Set(['en', 'sk', 'cs']))

    const { alternates } = await pageExports().generateMetadata(pageProps('en', ['about'])) as {
      alternates: { canonical: string; languages: Record<string, string> }
    }
    expect(alternates.canonical).toBe(`${siteUrl}/about`)
    expect(alternates.languages.cs).toBe(`${siteUrl}/cs/o-nas-cs`)
  })
})

// swaps the collection's documents for one test
async function withDocs(replacement: Doc[], run: () => Promise<void>) {
  const saved = docs.splice(0, docs.length, ...replacement)
  try {
    await run()
  } finally {
    docs.splice(0, docs.length, ...saved)
  }
}

const homeArgs = { collectionSlug: 'pages', slugField: 'slug', draft: false }

describe('home page resolution', () => {
  it('serves each locale root the document storing an empty slug there, else the one storing it in the default locale', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // payload's default locale is en: id 2 stores '' there, id 1 only in sk, nobody in cs
    await withDocs([
      { id: 1, slugs: { en: null, sk: '', cs: null } },
      { id: 2, slugs: { en: '', sk: null, cs: null } },
      { id: 3, slugs: { en: 'about', sk: 'o-nas', cs: null } }
    ], async () => {
      expect(await queryHomeDocs(homeArgs)).toEqual({ localized: true, ids: { sk: 1, en: 2, cs: 2 }, candidates: [1, 2] })
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('documents 1, 2 all store an empty slug'))

      const sitemap = await pageExports({ resolveLocales }).generateSitemap()
      expect(sitemap.map((entry) => entry.url)).toEqual([siteUrl, `${siteUrl}/en`, `${siteUrl}/o-nas`, `${siteUrl}/en/about`])
      expect(sitemap[0].alternates?.languages).toEqual({ sk: siteUrl, 'x-default': siteUrl })
    })
    warn.mockRestore()
  })

  it('falls back to the lowest id when no document stores an empty slug in the default locale', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await withDocs([
      { id: 5, slugs: { en: null, sk: '' } },
      { id: 4, slugs: { en: null, cs: '' } }
    ], async () => {
      expect((await queryHomeDocs(homeArgs)).ids).toEqual({ en: 4, sk: 5, cs: 4 })
    })
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('checks for no home page only when the slug is localized', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { localization } = payloadConfig
    payloadConfig.localization = undefined
    try {
      expect(await queryHomeDocs(homeArgs)).toEqual({ localized: false, ids: {}, candidates: [] })
      await pageExports({ resolveLocales }).generateSitemap()
      expect(error).not.toHaveBeenCalled()
    } finally {
      payloadConfig.localization = localization
      error.mockRestore()
    }
  })

  it('reads draft home pages in draft mode, as the page read does', async () => {
    find.mockClear()
    await queryHomeDocs({ ...homeArgs, draft: true })

    expect(find).toHaveBeenCalledWith(expect.objectContaining({ locale: 'all', draft: true, overrideAccess: true, limit: 0, pagination: false }))
  })

  it('names a collection with pages but no home page when building the sitemap', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await withDocs([{ id: 3, slugs: { en: 'about', sk: 'o-nas' } }], async () => {
      const sitemap = await pageExports({ resolveLocales }).generateSitemap()

      expect(sitemap.map((entry) => entry.url)).toEqual([`${siteUrl}/o-nas`, `${siteUrl}/en/about`])
      expect(error).toHaveBeenCalledWith(expect.stringContaining("no document stores an empty slug"))
    })
    error.mockRestore()
  })
})

describe('cache tags of page metadata', () => {
  const tagsOf = async (slug: string[]) => {
    cacheTag.mockClear()
    await pageExports({ resolveLocales }).generateMetadata(pageProps('en', slug))
    return cacheTag.mock.calls.flat() as string[]
  }

  it("keeps a page with a slug in every served locale off the collection's list tags", async () => {
    const tags = await tagsOf(['about'])

    expect(tags.length).toBeGreaterThan(0)
    expect(tags.filter((tag) => tag.includes(':list:') || tag === 'pages')).toEqual([])
  })

  it('tags a page missing from a locale with the slug list only, never the content list', async () => {
    const tags = await tagsOf(['careers'])

    expect(tags).toContain('pages:list:slugs')
    expect(tags.filter((tag) => tag.includes(':list:content'))).toEqual([])
  })
})

describe('createRootLayoutExports with resolveLocales', () => {
  it('generates static params for enabled locales only', async () => {
    expect(await layoutExports({ resolveLocales }).generateStaticParams()).toEqual([{ locale: 'sk' }, { locale: 'en' }])
    expect(await layoutExports().generateStaticParams()).toEqual([{ locale: 'en' }, { locale: 'sk' }, { locale: 'cs' }])
  })

  it('404s a locale that is known but not enabled', async () => {
    const props = { params: Promise.resolve({ locale: 'cs' }), children: null }
    await expect(layoutExports({ resolveLocales }).default(props)).rejects.toThrow('NEXT_NOT_FOUND')
  })
})

describe('buildLocalizedPath under localePrefix: always', () => {
  it('prefixes every locale with a leading slash', () => {
    const always = { locales: ['en', 'sk'], defaultLocale: 'en', localePrefix: 'always' } as never
    expect(buildLocalizedPath('en', undefined, 'about', { routing: always })).toBe('/en/about')
  })
})

describe('linkHref', () => {
  const narrowed = narrowRouting(routing, { locales: ['sk', 'en'], defaultLocale: 'sk' })
  const toPage = (slug: string) => ({ type: 'reference', reference: { relationTo: 'pages', value: { slug } } })

  it('prefixes internal links per routing, leaving the default locale bare', () => {
    expect(linkHref(toPage('o-nas'), { locale: 'sk', routing: narrowed })).toBe('/o-nas')
    expect(linkHref(toPage('about_team'), { locale: 'en', routing: narrowed })).toBe('/en/about/team')
    expect(linkHref(toPage(''), { locale: 'sk', routing: narrowed })).toBe('/')
    expect(linkHref(toPage(''), { locale: 'en', routing: narrowed })).toBe('/en')
  })

  it('mounts a collection under its path prefix', () => {
    const toPost = { type: 'reference', reference: { relationTo: 'posts', value: { slug: 'hello' } } }
    expect(linkHref(toPost, { locale: 'en', routing: narrowed, pagePathPrefixes: { posts: 'posts' } })).toBe('/en/posts/hello')
  })

  it('accepts a single-collection reference and works without routing', () => {
    expect(linkHref({ type: 'reference', reference: { slug: 'about' } })).toBe('/about')
  })

  it('returns custom urls as typed and nothing for an unpopulated reference', () => {
    expect(linkHref({ type: 'custom', url: 'https://x.dev' }, { locale: 'en', routing: narrowed })).toBe('https://x.dev')
    expect(linkHref({ type: 'reference', reference: { relationTo: 'pages', value: 4 } })).toBeUndefined()
    expect(linkHref(undefined)).toBeUndefined()
  })

  it('returns nothing for a doc with no slug in the locale instead of the home page', () => {
    const noSlug = (slug: null | undefined) => ({ type: 'reference', reference: { relationTo: 'pages', value: { id: 4, slug } } })
    expect(linkHref(noSlug(null), { locale: 'en', routing: narrowed })).toBeUndefined()
    expect(linkHref(noSlug(undefined), { locale: 'en', routing: narrowed })).toBeUndefined()
    expect(linkHref({ type: 'reference', reference: { id: 4 } })).toBeUndefined()
  })
})
