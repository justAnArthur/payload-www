import type { CollectionSlug, PayloadRequest, SanitizedCollectionConfig, SanitizedGlobalConfig } from 'payload'
import { ValidationError } from 'payload'

import { recordTranslationFailure, recordTranslationStatus } from '../review/recordTranslationStatus'
import { isolateReqLocale, type Doc } from './findEntityWithConfig'
import { updateEntity } from './updateEntity'

type Args = {
  req: PayloadRequest
  collectionSlug?: string
  globalSlug?: string
  id?: number | string
  locale: string
  /** the translated target-locale data, without `_locale`/`_parent_id`/timestamps */
  data: Record<string, unknown>
  config: SanitizedCollectionConfig | SanitizedGlobalConfig
  /** the source document the translation was made from */
  dataFrom: Doc
  overrideAccess: boolean
}

/** `failure` is set when the locale was not saved; retrying would fail the same way */
export type PersistResult = { failure?: string }

const hasUniqueSlug = (config: SanitizedCollectionConfig | SanitizedGlobalConfig) =>
  (config.flattenedFields ?? []).some((field) => field.name === 'slug' && 'unique' in field && field.unique === true)

/** the collections that share `collectionSlug`'s url namespace, itself first */
export const slugNamespaceOf = (req: PayloadRequest, collectionSlug: string): string[] => {
  const namespaces = (req.payload.config.custom?.translator?.slugNamespaces ?? []) as string[][]
  const shared = namespaces.find((each) => each.includes(collectionSlug)) ?? []
  return [collectionSlug, ...shared.filter((each) => each !== collectionSlug)]
}

/** another document in the same url namespace that already holds `slug` in `locale` */
const findSlugOwner = async ({ req, collectionSlug, id, locale, slug }: {
  req: PayloadRequest
  collectionSlug: string
  id?: number | string
  locale: string
  slug: string
}): Promise<{ collection: string; doc: Doc } | undefined> => {
  for (const collection of slugNamespaceOf(req, collectionSlug)) {
    const { docs } = await req.payload.find({
      collection: collection as CollectionSlug,
      locale,
      fallbackLocale: false,
      // a trashed document keeps its slug, and the unique index still holds it
      trash: true,
      where: collection === collectionSlug
        ? { and: [{ slug: { equals: slug } }, { id: { not_equals: id } }] }
        : { slug: { equals: slug } },
      limit: 1,
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req: isolateReqLocale(req)
    })

    if (docs[0]) return { collection, doc: docs[0] as Doc }
  }

  return undefined
}

const describeSlug = (slug: string) => slug === '' ? 'the index (empty slug)' : `\`${slug}\``

/**
 * saves one translated locale and records its status. a translated slug another document already
 * holds in that locale saves nothing: the unique index would reject it, and writing the other
 * fields without a slug would need a document-wide draft that the next publish in any locale
 * makes live. the clash is recorded instead, for a person to resolve in the review view.
 */
export const persistTranslation = async ({
  req, collectionSlug, globalSlug, id, locale, data, config, dataFrom, overrideAccess
}: Args): Promise<PersistResult> => {
  const fail = async (failure: string): Promise<PersistResult> => {
    req.payload.logger.warn({ msg: `[translate] ${collectionSlug ?? globalSlug}#${id ?? ''} → ${locale} not saved: ${failure}` })
    await recordTranslationFailure({ req, collectionSlug, globalSlug, id, locale, failure })
    return { failure }
  }

  const slug = data.slug
  if (collectionSlug && typeof slug === 'string' && (hasUniqueSlug(config) || slugNamespaceOf(req, collectionSlug).length > 1)) {
    const owner = await findSlugOwner({ req, collectionSlug, id, locale, slug })
    if (owner) return fail(`slug clash: ${describeSlug(slug)} already belongs to ${owner.collection} #${owner.doc.id} in ${locale}`)
  }

  try {
    await updateEntity({ collectionSlug, data, depth: 0, globalSlug, id, locale, overrideAccess, req })
  } catch (error) {
    // field validation is deterministic: the same data fails the same way on every retry
    if (!(error instanceof ValidationError)) throw error

    // another save took the slug between the check above and this write: the unique index says so
    const slugRejected = typeof slug === 'string' && error.data.errors.some(({ path }) => path === 'slug')
    return fail(slugRejected
      ? `slug clash: ${describeSlug(slug)} was taken by another ${collectionSlug ?? globalSlug} document in ${locale}`
      : `invalid: ${error.message}`)
  }

  await recordTranslationStatus({ req, collectionSlug, globalSlug, id, locale, config, dataFrom })

  return {}
}
