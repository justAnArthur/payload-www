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
import { CONTENT_LIST, SLUG_FIELD, SLUG_LIST } from '../../revalidate/contentLists'

type CacheContext = CacheHelpers & { payload: Payload }

let _helpers: CacheContext | null = null
let _config: SeedPayloadCacheArgs['config'] | null = null

type Seed = { promise: Promise<CacheContext>; failedAt?: number }
let _seed: Seed | null = null

/**
 * How long a failed start is kept before a read connects again. Some database hosts block an IP
 * that opens many failed connections, so during an outage every instance waits this long between
 * attempts instead of reconnecting on every read.
 */
export const SEED_RETRY_COOLDOWN_MS = 10_000

export type SeedPayloadCacheArgs = {
  config: SanitizedConfig | Promise<SanitizedConfig>
}

function startSeed(config: SeedPayloadCacheArgs['config']): Promise<CacheContext> {
  const seed: Seed = {
    promise: (async () => {
      const payload = await getPayload({ config: await config })
      _helpers = { ...createCacheHelpers(payload), payload }
      return _helpers
    })()
  }
  // when init fails after connecting (a failed migration or onInit), getPayload rejects without
  // handing back the instance and drops it without payload.destroy(), so this layer has nothing
  // to close; a pool that instance opened is Payload's to clean up
  seed.promise.catch(() => {
    seed.failedAt = Date.now()
  })
  _seed = seed
  return seed.promise
}

export function seedPayloadCache({ config }: SeedPayloadCacheArgs): void {
  if (_config) return
  _config = config
  startSeed(config)
}

async function requireCacheHelpers(): Promise<CacheContext> {
  if (_helpers) return _helpers
  if (_config) {
    // one start at a time; a failed one answers every read with its error until the cooldown
    // ends, then the next read connects again, as Payload's getPayload would on its own
    const cooledDown = _seed?.failedAt !== undefined && Date.now() - _seed.failedAt >= SEED_RETRY_COOLDOWN_MS
    return _seed && !cooledDown ? _seed.promise : startSeed(_config)
  }
  throw new Error(
    '[payload-www] seedPayloadCache({ config }) must be called before any query getter. ' +
    'createCollectionPageExports and createRootLayoutExports call it; a module that renders without them ' +
    '(app/global-not-found.tsx, a route handler, a custom layout) calls seedPayloadCache({ config }) itself, at module level.'
  )
}

// Every getter below runs in a long-lived 'use cache' scope, and whatever it returns is cached
// until a tag busts it. So a getter returns null only for a document that is really absent, and
// lets every other error (pool exhausted, timeout, refused connection) reject: Next does not
// cache a rejected entry, so the next render reads again, and a prerendered page keeps its last
// good version instead of being replaced by one without its header, footer or settings.
// The revalidate finders' findDocByID passes payload's disableErrors, which turns only NotFound
// (no such document) and Forbidden (read access denied) into null; database errors still throw.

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
  const slugField = args.slugField ?? SLUG_FIELD
  const find = (where: Where) => findDoc(args.collectionSlug as CollectionSlug, {
    where,
    locale: args.locale,
    draft: args.draft ?? false,
    // the local api skips read access by default, and that access is what hides draft-only docs
    overrideAccess: args.draft ?? false,
    depth: args.depth ?? RENDER_DEPTH
  } as never)

  const result = await find({ [slugField]: { equals: args.slug } })
  // a where clause reads the locale's own column, so the home page misses on '' in a locale it
  // was never written in (that column is null). serve the home page queryHomeDocs picks for the
  // locale then: a null slug alone also marks every other document missing from this locale
  const homeId = !result && isIndexSlug(args.slug)
    ? (await queryHomeDocs({ collectionSlug: args.collectionSlug, slugField, draft: args.draft ?? false })).ids[args.locale]
    : undefined
  const doc = result ?? (homeId !== undefined ? await find({ id: { equals: homeId } }) : null)

  return (doc ?? null) as unknown as DataFromCollectionSlug<S> | null
}

type DocId = number | string

export type HomeDocs = {
  /** Whether the slug is localized. Without localization there is one slug column and no per-locale home page. */
  localized: boolean
  /** The document served at each locale root, by locale. A locale with no home page is absent. */
  ids: Record<string, DocId>
  /** Every document storing an empty slug in some locale, lowest id first. */
  candidates: DocId[]
}

/**
 * The home page of a collection in every locale: the document storing an empty slug there, which
 * the unique slug field allows once per locale. In a locale no document stores '' in, it is the
 * document storing '' in payload's default locale, else the one with the lowest id. Several
 * documents storing '' (in different locales) are logged, since that is usually an editing mistake.
 *
 * One cached read for the whole collection, tagged with the slug-scoped list only: it refreshes
 * when a document joins or leaves the collection or a slug changes, not on every content edit.
 * Every argument is required so every caller shares one cache entry.
 */
export async function queryHomeDocs(args: { collectionSlug: string; slugField: string; draft: boolean }): Promise<HomeDocs> {
  'use cache'
  cacheLife('weeks')
  const { payload, cacheIds } = await requireCacheHelpers()
  const localization = payload.config.localization
  // an unlocalized slug field has one column: the plain '' lookup in queryDocBySlug finds the home page
  if (!localization) return { localized: false, ids: {}, candidates: [] }

  const { collectionSlug, slugField, draft } = args
  const { localeCodes, defaultLocale } = localization
  const result = await payload.find({
    collection: collectionSlug as CollectionSlug,
    locale: 'all',
    where: { or: localeCodes.map(code => ({ [`${slugField}.${code}`]: { equals: '' } })) },
    select: { [slugField]: true },
    sort: 'id',
    limit: 0,
    pagination: false,
    depth: 0,
    draft,
    // the local api skips read access by default, and that access is what hides draft-only docs
    overrideAccess: draft
  } as never)
  await cacheIds(result, collectionSlug as CollectionSlug, { list: SLUG_LIST, draft })

  const candidates = (result.docs as unknown as Record<string, unknown>[]).map(doc => ({
    id: doc.id as DocId,
    slugs: (doc[slugField] ?? {}) as Record<string, string | null | undefined>
  }))
  const primary = candidates.find(({ slugs }) => slugs[defaultLocale] === '') ?? candidates[0]

  if (candidates.length > 1)
    console.warn(
      `[payload-www] ${collectionSlug}: documents ${candidates.map(({ id }) => id).join(', ')} all store an empty ` +
      `slug, so each is the home page of the locales it stores it in. In the other locales the home page is ` +
      `${primary.id}. Give all but one of them a slug if that's not intended.`
    )

  const ids: Record<string, DocId> = {}
  for (const code of localeCodes) {
    const home = candidates.find(({ slugs }) => slugs[code] === '') ?? primary
    if (home) ids[code] = home.id
  }

  return { localized: true, ids, candidates: candidates.map(({ id }) => id) }
}

export async function queryGlobal<G extends string>(args: QueryGlobalArgs<G>): Promise<DataFromGlobalSlug<G> | null> {
  'use cache'
  cacheLife('weeks')
  const { findGlobal, payload } = await requireCacheHelpers()
  // no access check: a global's read access says who may call the API, and settings globals the site
  // renders from (metadata, llms) are closed there. Without one, payload answers a global with no row
  // with its defaults, never NotFound, so any error here is a failed read and rejects
  const result = await findGlobal(args.globalSlug as never, {
    locale: args.locale,
    draft: args.draft ?? false,
    depth: args.depth ?? RENDER_DEPTH
  } as never)
  // what access would have hidden: with drafts on, only a published global is public. One never
  // published, or unpublished since, has the status 'draft'
  const hasDrafts = Boolean(payload.config.globals.find(({ slug }) => slug === args.globalSlug)?.versions?.drafts)
  const { _status } = (result ?? {}) as { _status?: string }
  if (hasDrafts && !args.draft && _status !== 'published') return null
  return (result ?? null) as unknown as DataFromGlobalSlug<G> | null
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
  const slugField = args.slugField ?? SLUG_FIELD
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
