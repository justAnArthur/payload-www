import type { Metadata, MetadataRoute } from 'next'
import type { ImportMap, SanitizedConfig } from 'payload'
import type { ReactNode } from 'react'
import * as React from 'react'
import { isIndexSlug, paramsSlugToSlug, shapeHasIndexPath, type SlugShape, slugToParamsSlug } from '../metadata/slug'
import { type HomeDocs, queryAllDocs, queryAllLocaleSlugs, queryDoc, queryHomeDocs, RENDER_DEPTH, seedPayloadCache } from '../metadata/query'
import { SLUG_FIELD } from '../../revalidate/contentLists'
import { setRequestLocale } from "next-intl/server"
import { type GenerateStaticParamsProps, NextPageProps } from "./utils/checkParams"
import { buildAlternates, type PagePathPrefix, resolvePagePathPrefix, RoutingConfig } from "./utils/buildLocalizedPath"
import { createSiteDefaults, generateMeta } from "@justanarthur/payload-plugin-seo/next-metadata"
import { renderWWWDataModule } from "../renderWWWModule"
import { type ResolveLocales, resolveRouting } from "./utils/resolveRouting"

export type CreateCollectionPageExportsArgs<S extends string = 'pages'> = {
  slug?: S

  _payloadConfig: Promise<SanitizedConfig>
  importMap: ImportMap

  routing: RoutingConfig

  slugShape?: SlugShape

  /** Relationship / upload hops populated on the rendered document. `0` renders them as bare ids. */
  depth?: number

  /** Locales whose documents prerender at build. The rest render on their first request and cache from there. Defaults to every locale. */
  prerenderLocales?: string[]

  /**
   * Narrows `routing` to the locales this deployment serves, read at runtime (e.g. from a settings
   * global). Locales outside the result 404 and drop out of static params, alternates and the
   * sitemap; its default locale gets no prefix under `localePrefix: 'as-needed'`. Omit to serve
   * every locale of `routing`.
   */
  resolveLocales?: ResolveLocales
}

export type CreateCollectionPageExportsDeps<S extends string> = {
  getServerSideURL: () => string
  pagePathPrefix?: PagePathPrefix
} & (
  | {
    /**
     * Wraps the document in a `<Suspense>` boundary so the layout streams ahead of it, behind
     * `fallback`. Use it when the documents read request-time data (cookies, headers, uncached
     * fetches); without a boundary, that data blocks the whole route until it resolves (and,
     * under `cacheComponents`, needs a `<Suspense>` of its own inside the block that reads it).
     *
     * A boundary moves the document even when it has already finished. React's server renderer
     * counts the HTML it has flushed, starting with the shell (the layout around the page), and
     * outlines a completed boundary over 500 bytes once that count plus the boundary passes
     * `progressiveChunkSize` (12800 bytes, which Next does not change). A large document, or a
     * heavy layout with a small one, is then written as an empty `<template id="B:0">` in the
     * shell, with its content after the layout's footer in `<div hidden id="S:0">`, swapped in by
     * an inline script. This happens to prerendered and cached pages too, so clients that don't
     * run JS (crawlers, AI agents, validators) see an empty `<main>` and the `<h1>` after the
     * footer. A boundary that resolves after the shell has flushed lands at the end for the same
     * reason.
     */
    suspense: true
    /** Rendered while the document streams. Defaults to nothing. */
    fallback?: ReactNode
  }
  | {
    /** Default: the document renders inline, in document order, with no `<Suspense>` boundary. */
    suspense?: false
    /** Only with `suspense: true`: without a boundary nothing would show it. */
    fallback?: never
  }
)

export type CollectionDocEntry = {
  doc: Record<string, any>
  /** Absolute canonical URL in the listed locale. */
  url: string
  alternates: { languages: Record<string, string>; canonical: string }
  lastModified: string | Date
}

export function createCollectionPageExports<S extends string = 'pages'>(
  {
    slug: collectionSlug = 'pages' as S,

    _payloadConfig,
    importMap,

    routing,
    slugShape = 'single',
    depth = RENDER_DEPTH,
    prerenderLocales,
    resolveLocales
  }: CreateCollectionPageExportsArgs<S>,
  {
    getServerSideURL,
    pagePathPrefix,
    fallback,
    suspense = false
  }: CreateCollectionPageExportsDeps<S>
) {
  seedPayloadCache({ config: _payloadConfig })

  const siteUrl = getServerSideURL()

  const getRouting = () => resolveRouting(routing, resolveLocales)

  const readHomeDocs = () => queryHomeDocs({ collectionSlug, slugField: SLUG_FIELD, draft: false })

  // the locales whose root serves the document
  const homeLocalesOf = ({ ids }: HomeDocs, id: unknown) =>
    Object.keys(ids).filter(locale => ids[locale] === id)

  async function alternatesOf(locale: string, routing: RoutingConfig, id: number | string) {
    const localesSlug = (await queryAllLocaleSlugs({ id, collectionSlug })) ?? {}
    // only a locale the document has no slug in can be served by its root. a page with a slug in
    // every served locale skips the read, and with it the collection's list tag, so an edit to
    // another page leaves its metadata cached
    const homeLocales = routing.locales.some(served => !localesSlug[served])
      ? homeLocalesOf(await readHomeDocs(), id)
      : []
    return buildAlternates(locale, localesSlug, pagePathPrefix, { routing, siteUrl, homeLocales })
  }

  async function fetchDoc(locale: string, slug: string) {
    return queryDoc({
      slug,
      locale,
      depth,

      collectionSlug
    })
  }

  // notFound() has to run before the suspense boundary: once the shell streams, the status is already 200
  const default_ = async (props: NextPageProps): Promise<ReactNode> => {
    const params = await props.params

    const locale = params.locale as string
    const routing = await getRouting()
    if (!routing.locales.includes(locale)) {
      const { notFound } = await import('next/navigation')
      return notFound()
    } else
      setRequestLocale(locale)

    const slug = paramsSlugToSlug(params.slug, slugShape)

    const doc = await fetchDoc(locale, slug)
    if (!doc) {
      const { notFound } = await import('next/navigation')
      notFound()
    }

    const rendered = renderWWWDataModule(
      doc, { collectionSlug, config: _payloadConfig, importMap }, { ...props, locale, routing }
    )

    if (!suspense) return rendered

    return <React.Suspense fallback={fallback ?? null}>
      {rendered}
    </React.Suspense>
  }

  async function generateMetadata(props: NextPageProps): Promise<Metadata> {
    const params = await props.params

    const locale = params.locale as string
    const routing = await getRouting()
    if (!routing.locales.includes(locale)) {
      return {}
    }

    const slug = paramsSlugToSlug(params.slug, slugShape)

    const doc = await fetchDoc(locale, slug)

    const [docAlternates, siteDefaults] = await Promise.all([
      doc ? alternatesOf(locale, routing, doc.id) : Promise.resolve(null),
      createSiteDefaults({ config: _payloadConfig, locale })
    ])

    if (!doc || !docAlternates) return {}

    const { languages, canonical } = docAlternates
    // the document read has no slug in this locale and isn't the home page, so it has no page here
    if (canonical === undefined) return {}
    const alternates = { languages, canonical }

    const meta = await generateMeta({
      meta: doc.meta,
      url: canonical,
      type: 'website',
      locale,
      availableLocales: routing.locales,
      fallback: doc,
      siteDefaults
    })

    return { ...meta, alternates }
  }

  async function generateStaticParams(props: GenerateStaticParamsProps) {
    await props.params
    const { locales } = await getRouting()
    // Return every (locale, slug) pair across the prerendered locales. Next 16's
    // static shell pre-renders each pair; the layout's generateStaticParams
    // already supplies the per-locale fan-out, but listing the pairs here too
    // keeps the static shell self-describing if the layout ever drops the
    // locale fan-out. next calls this once per layout locale and needs a
    // non-empty result each time, so it returns the same pairs regardless.
    const perLocaleEntries = await Promise.all(
      (prerenderLocales?.filter(locale => locales.includes(locale)) ?? locales).map(async (locale) => {
        const docs = await queryAllDocs({ locale, collectionSlug })

        const entries = docs
          .filter(doc => !isIndexSlug(doc.slug))
          .map(doc => ({ locale, slug: slugToParamsSlug(doc.slug, slugShape) }))

        // the index document is addressed by the locale prefix alone, so only a shape whose
        // segment may be absent has a path for it. asking fetchDoc rather than picking from
        // `docs` keeps the enumerated entry to one per locale and to the document a request
        // for that path would actually be served.
        if (shapeHasIndexPath(slugShape) && await fetchDoc(locale, ''))
          entries.push({ locale, slug: slugToParamsSlug('', slugShape) })

        return entries
      })
    )
    return perLocaleEntries.flat()
  }

  /**
   * Every published document of the collection, read in `docLocale`, with its alternates and its
   * canonical URL there (`undefined` when it has no page in that locale).
   */
  async function readDocs(docLocale: string, routing: RoutingConfig) {
    const [docs, homes] = await Promise.all([
      queryAllDocs({ collectionSlug, locale: docLocale }),
      readHomeDocs()
    ])

    const entries = await Promise.all(docs.map(async doc => {
      const localesSlug = (await queryAllLocaleSlugs({ id: doc.id, collectionSlug })) ?? {}
      const { languages, canonical } = buildAlternates(docLocale, localesSlug, pagePathPrefix, {
        routing, siteUrl, homeLocales: homeLocalesOf(homes, doc.id)
      })
      return { doc: doc as Record<string, any>, languages, canonical, lastModified: doc.updatedAt || new Date() }
    }))

    return { entries, homes }
  }

  /**
   * Every published document of the collection that has a page in `locale` (the served default
   * when omitted), with its canonical URL there. Documents without a slug of their own in that
   * locale are left out, the default locale included: only the home page lives at a locale root.
   * Shared by the sitemap and llms.txt.
   */
  async function listDocs(locale?: string): Promise<CollectionDocEntry[]> {
    const routing = await getRouting()
    const docLocale = locale ?? routing.defaultLocale
    if (!routing.locales.includes(docLocale)) return []

    const { entries } = await readDocs(docLocale, routing)
    return entries.flatMap(({ doc, languages, canonical, lastModified }) =>
      canonical === undefined ? [] : [{ doc, url: canonical, alternates: { languages, canonical }, lastModified }])
  }

  /**
   * The published document served at `pathname` (`/sk/o-nas`, `/posts/hello`), at render depth,
   * with its canonical URL; `null` when the path is no document's canonical URL in this
   * collection. One lookup by slug, so it is cheap enough for a request handler.
   */
  async function findDoc(pathname: string): Promise<CollectionDocEntry | null> {
    const routing = await getRouting()
    let segments: string[]
    try {
      segments = pathname.split('/').filter(Boolean).map(decodeURIComponent)
    } catch {
      return null
    }

    const locale = routing.localePrefix !== 'never' && routing.locales.includes(segments[0])
      ? segments.shift()!
      : routing.defaultLocale

    const prefix = resolvePagePathPrefix(pagePathPrefix, locale, routing)?.split('/').filter(Boolean) ?? []
    if (prefix.some((part, i) => segments[i] !== part)) return null
    segments.splice(0, prefix.length)
    if (slugShape === 'single' && segments.length !== 1) return null

    const doc = await fetchDoc(locale, paramsSlugToSlug(segments, slugShape))
    if (!doc) return null

    const { languages, canonical } = await alternatesOf(locale, routing, doc.id)
    if (canonical === undefined) return null
    // another locale's slug (/sk/about) or a non-canonical form (/en/x under as-needed) is not
    // this document's URL: the page itself redirects those
    const trim = (path: string) => path.replace(/\/+$/, '') || '/'
    if (trim(new URL(canonical).pathname) !== trim(pathname)) return null

    return { doc: doc as Record<string, any>, url: canonical, alternates: { languages, canonical }, lastModified: doc.updatedAt || new Date() }
  }

  /**
   * One entry per page per locale it has a page in, each with the same alternates (every locale of
   * the page, and `x-default`), as Google asks for localized sitemaps. One listing read, in the
   * default locale: each document's alternates already carry its URL in every other locale.
   */
  async function generateSitemap(): Promise<MetadataRoute.Sitemap> {
    const routing = await getRouting()
    const { entries, homes } = await readDocs(routing.defaultLocale, routing)

    // without a home page an optional catch-all route serves nothing at "/": say why, loudly.
    // an unlocalized slug has no per-locale home page to find, so there is nothing to check
    if (homes.localized && shapeHasIndexPath(slugShape) && entries.length && !homes.candidates.length)
      console.error(
        `[payload-www] ${collectionSlug}: no document stores an empty slug, so no home page is served at the ` +
        `locale roots and none is in the sitemap. Set the home page's slug to empty.`
      )

    return entries.flatMap(({ languages, lastModified }) =>
      routing.locales.flatMap(locale => languages[locale] === undefined
        ? []
        : [{ url: languages[locale], alternates: { languages }, lastModified }]))
  }

  generateSitemap.getServerSideURL = getServerSideURL
  // the sitemap index addresses a route, not a localized page, so it stays on one segment
  generateSitemap.pagePathPrefix = resolvePagePathPrefix(pagePathPrefix, routing.defaultLocale, routing)
  // what createLlmsTxtFromCollections reads; riding on generateSitemap lets a host hand the same
  // functions to the sitemap index and to llms.txt without new page exports
  generateSitemap.collectionSlug = collectionSlug as string
  generateSitemap.payloadConfig = _payloadConfig
  generateSitemap.getRouting = getRouting
  generateSitemap.listDocs = listDocs
  // what createMarkdownFromCollections reads: the path lookup and the localized segment its links use
  generateSitemap.findDoc = findDoc
  generateSitemap.pathPrefix = pagePathPrefix

  return ({
    default: default_,
    // noinspection JSUnusedProperty — Next.js's page module runtime reads
    // `generateMetadata` off the exported object; TS / JetBrains can't see it.
    generateMetadata,
    generateStaticParams,
    generateSitemap
  })
}

type GenerateSitemapPageExportsArgs = CreateCollectionPageExportsDeps<any>

export function createSitemapFromCollections(...args: GenerateSitemapPageExportsArgs[]) {
  const baseUrl = args[0].getServerSideURL()

  return function sitemap() {
    const sitemaps = args.map(arg =>
      `${baseUrl}/${arg.pagePathPrefix}/sitemap.xml`
    )
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemaps.map((url) => `  <sitemap><loc>${url}</loc></sitemap>`).join('\n')}
</sitemapindex>`

    return new Response(xml, {
      headers: { 'Content-Type': 'application/xml' }
    })
  }
}
