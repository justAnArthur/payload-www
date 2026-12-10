import { createElement, type ReactNode, Suspense } from 'react'
import { renderToReadableStream } from 'react-dom/server.edge'
import { afterEach, beforeAll, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { CreateCollectionPageExportsDeps } from '../src/render/pages/createCollectionPageExports'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }))
vi.mock('next-intl/server', () => ({ setRequestLocale: () => {} }))
vi.mock('@justanarthur/payload-plugin-seo/next-metadata', () => ({
  createSiteDefaults: async () => ({}),
  generateMeta: async () => ({})
}))
// what the mocked renderWWWDataModule returns for the page's document; null unless a test sets it
const rendered = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('../src/render/renderWWWModule', () => ({ renderWWWDataModule: () => rendered.current }))

type Doc = { id: number; slugs: Record<string, string | null> }

// id 1 is the index document: an empty slug in en/uk, and untranslated (null) in de.
// id 4 claims the empty slug in en/uk too, so the enumeration has to pick one of the two.
// id 5 is written only in English: its null in uk/de means it has no page there, so it comes
// first to show a null slug alone is never taken for the index.
const docs: Doc[] = [
  { id: 5, slugs: { en: 'english-only', uk: null, de: null } },
  { id: 1, slugs: { en: '', uk: '', de: null } },
  { id: 2, slugs: { en: 'about', uk: 'pro-nas', de: 'ueber-uns' } },
  { id: 3, slugs: { en: 'legal_terms', uk: 'legal_terms', de: 'legal_terms' } },
  { id: 4, slugs: { en: '', uk: '', de: 'extra' } }
]

const slugIn = (doc: Doc, locale: string) => doc.slugs[locale] ?? null

type SlugWhere = Record<string, { equals?: string | null }>

type FindArgs = {
  locale: string
  limit?: number
  where?: SlugWhere & { or?: SlugWhere[] }
}

// payload's where clause reads the locale's own column — no fallback, so null only matches null.
// `slug.<locale>` reads that locale's column instead
function matches(doc: Doc, locale: string, where: SlugWhere & { or?: SlugWhere[] }): boolean {
  if (where.or) return where.or.some((clause) => matches(doc, locale, clause))
  return Object.entries(where).every(([path, { equals }]) => {
    const [, pathLocale = locale] = path.split('.')
    return slugIn(doc, pathLocale) === (equals ?? null)
  })
}

const find = vi.fn(async ({ locale, limit, where }: FindArgs) => {
  const matching = where ? docs.filter((doc) => matches(doc, locale, where)) : docs
  const page = limit ? matching.slice(0, limit) : matching
  return { docs: page, totalDocs: matching.length, page: 1, totalPages: 1 }
})

const findByID = async ({ id, locale }: { id: number; locale: string }) => {
  const doc = docs.find((d) => d.id === id)
  if (!doc) return null
  return { id: doc.id, slug: locale === 'all' ? doc.slugs : slugIn(doc, locale) }
}

vi.mock('payload', () => ({
  getPayload: async () => ({
    config: {
      collections: [],
      globals: [],
      localization: { localeCodes: ['en', 'uk', 'de'] },
      custom: { payloadRevalidate: { lists: {}, options: {} } }
    },
    find,
    findByID
  })
}))

const { createCollectionPageExports } = await import('../src/render/pages/createCollectionPageExports')
const { queryDocBySlug, seedPayloadCache } = await import('../src/render/metadata/query')

const routing = { locales: ['en', 'uk', 'de'], defaultLocale: 'en', localePrefix: 'as-needed' }

function exportsFor(slugShape: 'single' | 'catch-all', prerenderLocales?: string[], deps: Record<string, unknown> = {}) {
  return createCollectionPageExports(
    {
      _payloadConfig: Promise.resolve({} as never),
      importMap: {} as never,
      routing: routing as never,
      slugShape,
      prerenderLocales
    },
    { getServerSideURL: () => 'https://example.com', ...deps }
  )
}

const params = (slugShape: 'single' | 'catch-all') =>
  exportsFor(slugShape).generateStaticParams({ params: {} })

beforeAll(() => {
  seedPayloadCache({ config: Promise.resolve({} as never) })
})

describe('generateStaticParams', () => {
  it('enumerates the index document for a catch-all route', async () => {
    const entries = await params('catch-all')

    expect(entries).toContainEqual({ locale: 'en', slug: [] })
    expect(entries).toContainEqual({ locale: 'uk', slug: [] })
  })

  it('enumerates the index document once per locale when several docs claim the empty slug', async () => {
    const entries = await params('catch-all')

    expect(entries.filter((entry) => entry.locale === 'en' && entry.slug.length === 0)).toHaveLength(1)
  })

  it('enumerates the index document for a locale that stores null instead of an empty slug', async () => {
    const entries = await params('catch-all')

    expect(entries).toContainEqual({ locale: 'de', slug: [] })
  })

  it('still enumerates nested and plain slugs', async () => {
    const entries = await params('catch-all')

    expect(entries).toContainEqual({ locale: 'en', slug: ['about'] })
    expect(entries).toContainEqual({ locale: 'en', slug: ['legal', 'terms'] })
  })

  it('skips the index document for a required [slug] route, which has no path for it', async () => {
    const entries = await params('single')

    expect(entries.filter((entry) => entry.slug === '')).toHaveLength(0)
    expect(entries).toContainEqual({ locale: 'en', slug: 'about' })
    expect(entries).toContainEqual({ locale: 'en', slug: 'legal_terms' })
  })
})

describe('prerenderLocales', () => {
  it('enumerates only the listed locales', async () => {
    const entries = await exportsFor('single', ['en']).generateStaticParams({ params: { locale: 'de' } })

    expect(new Set(entries.map((entry) => entry.locale))).toEqual(new Set(['en']))
    expect(entries).toContainEqual({ locale: 'en', slug: 'about' })
  })

  it('defaults to every locale', async () => {
    const entries = await params('single')

    expect(new Set(entries.map((entry) => entry.locale))).toEqual(new Set(routing.locales))
  })
})

describe('queryDocBySlug on an empty slug', () => {
  it('serves the first document storing an empty slug', async () => {
    expect(await queryDocBySlug({ collectionSlug: 'pages', slug: '', locale: 'en' })).toMatchObject({ id: 1 })
  })

  // de stores null for the index (id 1) and for the English-only page listed ahead of it (id 5)
  it('falls back to the document storing an empty slug in another locale, not any null slug', async () => {
    expect(await queryDocBySlug({ collectionSlug: 'pages', slug: '', locale: 'de' })).toMatchObject({ id: 1 })
  })

  it('does not fall back to a null slug for a non-empty request', async () => {
    expect(await queryDocBySlug({ collectionSlug: 'pages', slug: 'missing', locale: 'de' })).toBeNull()
  })
})

describe('findDoc', () => {
  const findDoc = (pathname: string, deps: Record<string, unknown> = {}) =>
    exportsFor('catch-all', undefined, deps).generateSitemap.findDoc(pathname)

  it('finds the index document at the root and at a locale prefix', async () => {
    expect(await findDoc('/')).toMatchObject({ doc: { id: 1 }, url: 'https://example.com' })
    expect(await findDoc('/uk')).toMatchObject({ doc: { id: 1 }, url: 'https://example.com/uk' })
  })

  it('finds a document by its localized slug, nested slugs included', async () => {
    expect(await findDoc('/uk/pro-nas')).toMatchObject({ doc: { id: 2 }, url: 'https://example.com/uk/pro-nas' })
    expect(await findDoc('/legal/terms/')).toMatchObject({ doc: { id: 3 } })
  })

  it("misses another locale's slug, the default locale's prefix and unknown paths", async () => {
    expect(await findDoc('/uk/about')).toBeNull()
    expect(await findDoc('/en/about')).toBeNull()
    expect(await findDoc('/missing')).toBeNull()
  })

  it('requires the collection prefix', async () => {
    expect(await findDoc('/about', { pagePathPrefix: 'posts' })).toBeNull()
    expect(await findDoc('/posts/about', { pagePathPrefix: 'posts' })).toMatchObject({ doc: { id: 2 }, url: 'https://example.com/posts/about' })
  })

  it('takes exactly one segment for a [slug] route', async () => {
    const single = exportsFor('single').generateSitemap.findDoc
    expect(await single('/about')).toMatchObject({ doc: { id: 2 } })
    expect(await single('/legal/terms')).toBeNull()
  })
})

describe('suspense', () => {
  const render = (deps: Record<string, unknown>) =>
    exportsFor('catch-all', undefined, deps).default({ params: Promise.resolve({ locale: 'en', slug: ['about'] }) } as never)

  afterEach(() => {
    rendered.current = null
  })

  it('renders the document itself by default', async () => {
    rendered.current = 'document'
    expect(await render({})).toBe('document')
  })

  it('wraps the document in a Suspense boundary with suspense: true', async () => {
    const element = await render({ suspense: true }) as { type: unknown }
    expect(element.type).toBe(Suspense)
  })

  it('accepts fallback only with suspense: true', () => {
    type Deps = CreateCollectionPageExportsDeps<'pages'>
    const base = { getServerSideURL: () => '' }
    expectTypeOf({ ...base, suspense: true as const, fallback: 'loading' }).toExtend<Deps>()
    expectTypeOf(base).toExtend<Deps>()
    expectTypeOf({ ...base, fallback: 'loading' }).not.toExtend<Deps>()
    expectTypeOf({ ...base, suspense: false as const, fallback: 'loading' }).not.toExtend<Deps>()
  })

  // These document React's current outlining, not this library's logic: the server renderer
  // moves a finished boundary over 500 bytes out of place once the HTML already flushed (the
  // shell) plus the boundary passes progressiveChunkSize (12800 bytes), as a <template id="B:0">
  // placeholder plus a hidden <div id="S:0"> after the rest of the page. If a React upgrade
  // changes that, the suspense: true expectations may need updating; the defaults must not.
  describe('server HTML', () => {
    const html = async (deps: Record<string, unknown>, { documentBytes, layoutBytes }: { documentBytes: number, layoutBytes: number }) => {
      rendered.current = createElement('main', null,
        createElement('h1', null, 'About us'),
        createElement('p', null, 'x'.repeat(documentBytes))
      )
      const page = await render(deps) as ReactNode
      const stream = await renderToReadableStream(
        createElement('body', null,
          createElement('header', null, 'h'.repeat(layoutBytes)),
          page,
          createElement('footer', null, 'Footer')
        )
      )
      await stream.allReady
      return new Response(stream).text()
    }

    const cases = {
      'a document over 12.8 KB': { documentBytes: 20_000, layoutBytes: 0 },
      'a small document in a layout over 12.8 KB': { documentBytes: 1_000, layoutBytes: 13_000 }
    }

    for (const [name, sizes] of Object.entries(cases)) {
      describe(name, () => {
        it('keeps the document inline, before the footer, by default', async () => {
          const out = await html({}, sizes)
          expect(out).not.toContain('<template id="B:')
          expect(out).not.toContain('id="S:')
          expect(out.indexOf('<h1>About us</h1>')).toBeLessThan(out.indexOf('<footer>'))
        })

        it('outlines the document behind a boundary with suspense: true', async () => {
          const out = await html({ suspense: true }, sizes)
          expect(out).toContain('<template id="B:0">')
          expect(out).toContain('<div hidden id="S:0">')
          expect(out.indexOf('<template id="B:0">')).toBeLessThan(out.indexOf('<footer>'))
          expect(out.indexOf('<h1>About us</h1>')).toBeGreaterThan(out.indexOf('<footer>'))
        })
      })
    }
  })
})
