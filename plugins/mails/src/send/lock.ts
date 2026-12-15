import type { Payload } from 'payload'

import { LOCKS } from '../constants'
import { ConflictError } from '../errors'
import { createOnce } from '../ids'

/** Longer than a send can take (see `SEND_TIMEOUT`), so only the lock of a crashed process gets this old. */
export const STALE_AFTER = 15 * 60 * 1000

/**
 * Runs `action` while no other request or process holds `key`, e.g. the sender. The lock is a row in the
 * database, because the app may run in many processes. A taken lock is an error, never a wait, so two
 * locks at a time cannot block each other.
 */
export const withLock = async <T>(payload: Payload, key: string, action: () => Promise<T>): Promise<T> => {
  const { docs } = await payload.find({ collection: LOCKS, where: { key: { equals: key } }, limit: 1, depth: 0 })
  if (docs[0] && Date.now() - new Date(docs[0].createdAt).getTime() > STALE_AFTER) {
    // by its age too: SQLite may give the id to the lock that somebody else takes in the meantime
    const { id, createdAt } = docs[0]
    await payload.delete({ collection: LOCKS, where: { and: [{ id: { equals: id } }, { createdAt: { equals: createdAt } }] } })
  }

  const lock = await createOnce(payload, LOCKS, { field: 'key', value: key })
  if (lock === null) throw new ConflictError('Another mail of this sender or to this contact is on its way. Try again in a moment.')

  try {
    return await action()
  } finally {
    await payload.delete({ collection: LOCKS, id: lock })
  }
}
