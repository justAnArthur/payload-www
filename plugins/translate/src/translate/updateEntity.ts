import type { CollectionSlug, GlobalSlug, PayloadRequest, TypeWithID } from 'payload'
import { APIError } from 'payload'

import { isolateReqLocale } from './findEntityWithConfig'

type Args = {
  collectionSlug?: string
  data: Record<string, any>
  depth?: number
  globalSlug?: string
  id?: number | string
  locale: string
  overrideAccess?: boolean
  req: PayloadRequest
}

export const updateEntity = ({
                               collectionSlug,
                               data,
                               depth: incomingDepth,
                               globalSlug,
                               id,
                               locale,
                               overrideAccess,
                               req
                             }: Args): Promise<Record<string, unknown> & TypeWithID> => {
  if (!collectionSlug && !globalSlug) throw new APIError('Bad Request', 400)

  const isGlobal = !!globalSlug

  if (!isGlobal && !id) throw new APIError('Bad Request', 400)

  const depth = incomingDepth ?? req.payload.config.defaultDepth

  const isolatedReq = isolateReqLocale(req)

  const promise = isGlobal
    ? req.payload.updateGlobal({
        data,
        depth,
        context: { disableAutoTranslate: true },
        // a global's update merges the data into the stored global read in this locale; with
        // fallback on, every field the locale lacks would be read, and saved, as the default
        // locale's value, skipped fields included
        fallbackLocale: false,
        locale: locale as any,
        overrideAccess,
        req: isolatedReq,
        slug: globalSlug as GlobalSlug
      })
    : req.payload.update({
        collection: collectionSlug as CollectionSlug,
        context: { disableAutoTranslate: true },
        data,
        depth,
        fallbackLocale: false,
        id: id as number | string,
        locale: locale as any,
        overrideAccess,
        req: isolatedReq
      })

  return promise as any
}
