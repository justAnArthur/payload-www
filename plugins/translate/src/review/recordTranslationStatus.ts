import { type PayloadRequest, type SanitizedCollectionConfig, type SanitizedGlobalConfig, ValidationError } from 'payload'

import { collectTranslatableFields } from './collectTranslatableFields'
import { TRANSLATION_STATUS_SLUG } from './constants'
import { entityKey } from './entityKey'
import { sourceHash } from './sourceHash'

type Args = {
  req: PayloadRequest
  collectionSlug?: string
  globalSlug?: string
  id?: number | string
  locale: string
  config: SanitizedCollectionConfig | SanitizedGlobalConfig
  dataFrom: Record<string, unknown>
  /** set when a person marks the locale reviewed rather than a job translating it */
  reviewedBy?: string
}

const INDEX_FIELDS = new Set(['entity', 'locale'])

/** sqlite names one column of the composite index (`entity`); postgres reads the key from the
 *  constraint detail, so the path is the whole key (`entity, locale`) */
const isIndexPath = (path: string) => path.split(',').map((part) => part.trim()).every((part) => INDEX_FIELDS.has(part))

export const isUniqueViolation = (error: unknown) =>
  error instanceof ValidationError && error.data.errors.some(({ path }) => isIndexPath(path))

export const upsertTranslationStatus = async (
  req: PayloadRequest,
  entity: string,
  locale: string,
  data: Record<string, unknown>
) => {
  if (!req.payload.collections[TRANSLATION_STATUS_SLUG as never]) return

  const findRow = async () => {
    const { docs } = await req.payload.find({
      collection: TRANSLATION_STATUS_SLUG as never,
      where: { and: [{ entity: { equals: entity } }, { locale: { equals: locale } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req
    })
    return docs[0] as { id: number | string } | undefined
  }

  const update = (row: { id: number | string }) =>
    req.payload.update({ collection: TRANSLATION_STATUS_SLUG as never, id: row.id, data, overrideAccess: true, req })

  const row = await findRow()
  if (row) return void await update(row)

  try {
    await req.payload.create({ collection: TRANSLATION_STATUS_SLUG as never, data: { entity, locale, ...data } as never, overrideAccess: true, req })
  } catch (error) {
    // another writer created the row first and the unique (entity, locale) index refused this one;
    // Payload reports a unique violation as a ValidationError on the index's fields
    if (!isUniqueViolation(error)) throw error
    const created = await findRow()
    if (!created) throw error
    await update(created)
  }
}

/** stores the source fingerprint a locale was translated or reviewed against */
export const recordTranslationStatus = async ({ req, collectionSlug, globalSlug, id, locale, config, dataFrom, reviewedBy }: Args) => {
  const hash = sourceHash(collectTranslatableFields({
    config,
    dataFrom,
    dataTarget: {},
    options: req.payload.config.custom?.translator?._options
  }))

  const now = new Date().toISOString()

  await upsertTranslationStatus(
    req,
    entityKey({ collectionSlug, globalSlug, id }),
    locale,
    // a translated or reviewed locale has no open failure any more
    reviewedBy
      ? { reviewedHash: hash, reviewedAt: now, reviewedBy, failure: null }
      : { sourceHash: hash, translatedAt: now, failure: null }
  )
}

/** why a job could not save this locale; the review view shows it until a translation or review succeeds */
export const recordTranslationFailure = ({ req, collectionSlug, globalSlug, id, locale, failure }: {
  req: PayloadRequest
  collectionSlug?: string
  globalSlug?: string
  id?: number | string
  locale: string
  failure: string
}) => upsertTranslationStatus(req, entityKey({ collectionSlug, globalSlug, id }), locale, { failure })
