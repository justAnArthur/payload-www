import type {
  CollectionSlug,
  DataFromCollectionSlug,
  DataFromGlobalSlug,
  Payload,
  SanitizedConfig,
  SelectType,
  Sort,
  Where
} from 'payload'
import type { CacheHelpers } from '@pro-laico/payload-revalidate/cache'
import { createCacheHelpers } from '@pro-laico/payload-revalidate/cache'
import { tagsFor } from '@pro-laico/payload-revalidate'
import { cacheLife } from 'next/cache'
import { getPayload } from 'payload'
import { isIndexSlug } from './slug'
import { CONTENT_LIST } from '../../revalidate/contentLists'

type CacheContext = CacheHelpers & { payload: Payload }

let _helpers: CacheContext | null = null
let _seedPromise: Promise<void> | null = null

export type SeedPayloadCacheArgs = {
  config: SanitizedConfig | Promise<SanitizedConfig>
}

export function seedPayloadCache({ config }: SeedPayloadCacheArgs): void {
  if (_helpers || _seedPromise) return
  _seedPromise = (async () => {
    const payload = await getPayload({ config: await config })
    _helpers = { ...createCacheHelpers(payload), payload }
  })()
}

async function requireCacheHelpers(): Promise<CacheContext> {
  if (_helpers) return _helpers
  if (_seedPromise) {
    await _seedPromise
    if (_helpers) return _helpers
  }
  throw new Error(
    '[payload-www] seedPayloadCache({ config }) must be called before any query getter. ' +
    'createCollectionPageExports and createRootLayoutExports call it; a module that renders without them ' +
    '(app/global-not-found.tsx, a route handler, a custom layout) calls seedPayloadCache({ config }) itself, at module level.'
  )
}

// payload's own default: the revalidate finders fall back to 0, which renders every upload as a bare id
export const RENDER_DEPTH = 2

export type QueryCollectionArgs<S extends string> = {
  collectionSlug: S
  slug: string
  slugField?: string
  locale: string
  draft?: boolean
  depth?: number
}

export type QueryGlobalArgs<G extends string> = {
  globalSlug: G
  locale: string
  depth?: number
  draft?: boolean
}

export type QueryListArgs<S extends string> = {
  collectionSlug: S
  slugField?: string
  locale: string
}

export type QueryDocsArgs<S extends string> = {
  collectionSlug: S
  locale: string
  where?: Where
  sort?: Sort
  limit?: number
  page?: number
  depth?: number
  select?: SelectType
  draft?: boolean
  // a narrower list scope declared on revalidatePlugin; defaults to the content scope every collection gets
  list?: string
}

export type QueryDocsResult<S extends string> = {
  docs: DataFromCollectionSlug<S>[]
  totalDocs: number
  totalPages: number
  page: number
}

export type QueryDocArgs =
  | ({ globalSlug: string; locale: string; draft?: boolean; depth?: number })
  | ({ collectionSlug: string; slug: string; slugField?: string; locale: string; draft?: boolean; depth?: number })

export async function queryDocBySlug<S extends string>(args: QueryCollectionArgs<S>): Promise<DataFromCollectionSlug<S> | null> {
  'use cache'
  cacheLife('weeks')
  const { findDoc } = await requireCacheHelpers()
  const slugField = args.slugField ?? 'slug'
  const find = (slug: string | null) => findDoc(args.collectionSlug as CollectionSlug, {
    where: { [slugField]: { equals: slug } },
    locale: args.locale,
    draft: args.draft ?? false,
    // the local api skips read access by default, and that access is what hides draft-only docs
    overrideAccess: args.draft ?? false,
    depth: args.depth ?? RENDER_DEPTH
  } as never)

  const result = await find(args.slug)
  // a where clause reads the locale's own column, so a locale that never got a slug misses on ''.
  // the stored '' still wins — only look for null when no document claims the empty slug.
  const doc = result ?? (isIndexSlug(args.slug) ? await find(null) : null)

  return (doc ?? null) as unknown as DataFromCollectionSlug<S> | null
}

export async function queryGlobal<G extends string>(args: QueryGlobalArgs<G>): Promise<DataFromGlobalSlug<G> | null> {
  'use cache'
  cacheLife('weeks')
  const { findGlobal } = await requireCacheHelpers()
  try {
    // no access check, as in 1.x: a header or footer that was never published would render empty
    const result = await findGlobal(args.globalSlug as never, {
      locale: args.locale,
      draft: args.draft ?? false,
      depth: args.depth ?? RENDER_DEPTH
    } as never)
    return (result ?? null) as unknown as DataFromGlobalSlug<G> | null
  } catch (error) {
    console.warn('[WWW] queryGlobal failed', { globalSlug: args.globalSlug, locale: args.locale, error: String(error) })
    return null
  }
}

export async function queryAllDocs<S extends string = string>(args: QueryListArgs<S>): Promise<DataFromCollectionSlug<S>[]> {
  'use cache'
  cacheLife('weeks')
  const { findIds, findDocByID } = await requireCacheHelpers()
  const collection = args.collectionSlug as CollectionSlug
  // findIds spreads into payload.find, which caps at 10 docs unless pagination is off
  const { ids } = await findIds(collection, { locale: args.locale, pagination: false, overrideAccess: false } as never)
  if (ids.length === 0) return []
  // enumeration: callers read slug and updatedAt only
  const docs = await Promise.all(
    ids.map((id) => findDocByID(collection, id, { locale: args.locale, overrideAccess: false, depth: 0 } as never))
  )
  return docs.filter((d): d is NonNullable<typeof d> => d !== null) as unknown as DataFromCollectionSlug<S>[]
}

export async function queryDocs<S extends string>({
  collectionSlug,
  list = CONTENT_LIST,
  draft = false,
  depth = RENDER_DEPTH,
  ...find
}: QueryDocsArgs<S>): Promise<QueryDocsResult<S>> {
  'use cache'
  cacheLife('weeks')
  const { payload, cacheIds, cacheDoc } = await requireCacheHelpers()
  const collection = collectionSlug as CollectionSlug
  const result = await payload.find({ ...find, collection, draft, depth, overrideAccess: draft } as never)

  // the list tag busts on membership changes and any edit; doc tags on edits to anything populated into a listed doc
  await cacheIds(result, collection, { list, draft })
  for (const doc of result.docs) await cacheDoc(doc, collection, { draft })

  return {
    docs: result.docs as unknown as DataFromCollectionSlug<S>[],
    totalDocs: result.totalDocs,
    totalPages: result.totalPages,
    page: result.page ?? 1
  }
}

export async function queryDoc(args: QueryDocArgs) {
  if ('globalSlug' in args) return queryGlobal(args)
  return queryDocBySlug(args)
}

export async function queryAllLocaleSlugs(args: {
  collectionSlug: string
  id: number | string
  slugField?: string
}): Promise<Record<string, string> | null> {
  'use cache'
  cacheLife('weeks')
  const { findDocByID } = await requireCacheHelpers()
  const slugField = args.slugField ?? 'slug'
  const doc = await findDocByID(
    args.collectionSlug as CollectionSlug,
    args.id,
    { locale: 'all', select: { [slugField]: true } as never, overrideAccess: false }
  )
  const localeMap = doc?.[slugField]
  if (localeMap && typeof localeMap === 'object') return localeMap as unknown as Record<string, string>
  return null
}

export async function queryDocByID<S extends string = string>(args: {
  collectionSlug: S
  id: number | string
  locale: string
  draft?: boolean
  depth?: number
}): Promise<DataFromCollectionSlug<S> | null> {
  'use cache'
  cacheLife('weeks')
  const { findDocByID } = await requireCacheHelpers()
  return (await findDocByID(args.collectionSlug as CollectionSlug, args.id, {
    locale: args.locale,
    draft: args.draft ?? false,
    overrideAccess: args.draft ?? false,
    depth: args.depth ?? RENDER_DEPTH
  } as never)) as DataFromCollectionSlug<S> | null
}

export { tagsFor }
