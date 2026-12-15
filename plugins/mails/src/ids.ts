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
 */
export const createOnce = async (
  payload: Payload,
  collection: string,
  unique: { field: string; value: string },
  data: Record<string, unknown> = {}
): Promise<DocID | null> => {
  const exists = async () => {
    const { totalDocs } = await payload.count({ collection, where: { [unique.field]: { equals: unique.value } } })
    return totalDocs > 0
  }
  if (await exists()) return null

  try {
    // without `req`: the row has to be committed at once, not with the caller's transaction
    const { id } = await payload.create({ collection, data: { ...data, [unique.field]: unique.value } })
    return id
  } catch (error) {
    if (await exists()) return null
    throw error
  }
}
