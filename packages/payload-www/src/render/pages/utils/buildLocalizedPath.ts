import type { RoutingConfig as GenericRoutingConfig } from "next-intl/routing"
import { slugToPath } from "../../metadata/slug"

export type RoutingConfig = GenericRoutingConfig<string[], any, any, any>

/**
 * URL segment a collection is mounted under. A string is used for every locale; a record
 * localizes it (`{ en: 'posts', sk: 'prispevky' }`), so a host serving localized routes
 * gets canonical/hreflang URLs that match the URLs it actually serves. Locales missing
 * from the record fall back to the default locale.
 */
export type PagePathPrefix = string | Record<string, string>

export function resolvePagePathPrefix(
  prefix: PagePathPrefix | undefined, locale: string, routing: RoutingConfig
) {
  if (typeof prefix !== 'object') return prefix
  return prefix[locale] ?? prefix[routing.defaultLocale]
}

export function buildLocalizedPath(
  locale: string, prefix: PagePathPrefix | undefined, slug: string | undefined, { routing }: { routing: RoutingConfig }
) {
  const path = slugToPath(slug)
  const localePrefix = resolvePagePathPrefix(prefix, locale, routing)

  return `${
    routing.localePrefix === 'never'
      ? ''
      : routing.localePrefix === 'always'
        ? '/' + locale
        : routing.localePrefix === 'as-needed'
          ? locale === routing.defaultLocale
            ? ''
            : '/' + locale
          : (() => {
            throw new Error('Unsupported locale prefix')
          })()
  }${
    localePrefix
      ? '/' + localePrefix
      : ''
  }${
    path
      ? '/' + path
      : ''
  }`
}

type PathOptions = {
  routing: RoutingConfig
  /** Locales whose root serves this document (queryHomeDocs). Empty or absent for every page but the home page. */
  homeLocales?: readonly string[]
}

/**
 * The path of the document in every locale it has a page in: the locales it has a slug in, and
 * those whose root serves it (`homeLocales`). A document without a slug in a locale has no page
 * there; it is never taken for the home page because of that.
 */
export function buildLocalizedPaths(
  localesSlug: Record<string, string | null | undefined>,
  pagePathPrefix: PagePathPrefix | undefined,
  { routing, homeLocales = [] }: PathOptions
) {
  return routing.locales.reduce((paths, locale) => {
    const slug = localesSlug[locale] || undefined

    if (!slug && !homeLocales.includes(locale)) return paths

    paths[locale] = buildLocalizedPath(locale, pagePathPrefix, slug, { routing })
    return paths
  }, {} as Record<string, string>)
}

/**
 * hreflang alternates and the canonical URL of a document in `locale`. `canonical` is `undefined`
 * when the document has no page in `locale`: it is never pointed at the locale root or listing.
 */
export function buildAlternates(
  locale: string,
  localesSlug: Record<string, string | null | undefined>,
  pagePathPrefix: PagePathPrefix | undefined,
  { siteUrl, ...options }: PathOptions & { siteUrl: string }
): { languages: Record<string, string>; canonical: string | undefined } {
  const localizedPaths = buildLocalizedPaths(localesSlug, pagePathPrefix, options)

  const defaultPath = localizedPaths[options.routing.defaultLocale]
  if (defaultPath !== undefined) localizedPaths['x-default'] = defaultPath

  const canonical = localizedPaths[locale]

  return ({
    languages: Object.fromEntries(Object.entries(localizedPaths).map(([key, value]) =>
      [key, siteUrl + value])),
    canonical: canonical === undefined ? undefined : siteUrl + canonical
  })
}
