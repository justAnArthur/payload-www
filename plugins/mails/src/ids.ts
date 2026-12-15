import type { Payload, PayloadRequest } from 'payload'
import { APIError } from 'payload'

import type { DocID } from './types'

/** The id of a relationship, populated or not. */
export const idOf = (value: DocID | { id: DocID } | null | undefined): DocID | undefined =>
  (value && typeof value === 'object' ? value.id : value) ?? undefined

/** The `:id` of the route in the type the database uses. */
export const routeId = (req: PayloadRequest): DocID => {
  const raw = req.routeParams?.id as string | undefined
  const id = req.payload.db.defaultIDType === 'number' ? Number(raw) : raw
  if (!id) throw new APIError('Not a valid id.', 400, undefined, true)
  return id
}

/**
 * Creates a row whose `unique` field decides who was first, and resolves to its id, or to `null` when
 * such a row is there already, also when another request created it at the same moment.
 *
 * Pass `req` only to take part in its transaction. Without it the row is committed at once, which a lock
 * needs.
 */
export const createOnce = async (
  payload: Payload,
  collection: string,
  unique: { field: string; value: string },
  { data, req }: { data?: Record<string, unknown>; req?: PayloadRequest } = {}
): Promise<DocID | null> => {
  const exists = async () => {
    const { totalDocs } = await payload.count({ collection, where: { [unique.field]: { equals: unique.value } }, req })
    return totalDocs > 0
  }
  const create = async () =>
    (await payload.create({ collection, data: { ...data, [unique.field]: unique.value }, req })).id

  if (await exists()) return null
  try {
    return await create()
  } catch {
    // somebody was faster, or was and is gone again; a fault of another kind comes back on the second try
    return (await exists()) ? null : create()
  }
}
