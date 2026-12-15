import type { Payload } from 'payload'

import { LOCKS } from '../constants'
import { ConflictError } from '../errors'
import { createOnce } from '../ids'

/** Longer than a send can take (see `SEND_TIMEOUT`), so only the lock of a crashed process gets this old. */
export const STALE_AFTER = 15 * 60 * 1000

/**
 * Runs `action` while no other request or process acts for this sender. The lock is a row in the
 * database, because the app may run in many processes.
 */
export const withSenderLock = async <T>(payload: Payload, sender: string, action: () => Promise<T>): Promise<T> => {
  const { docs } = await payload.find({ collection: LOCKS, where: { sender: { equals: sender } }, limit: 1, depth: 0 })
  if (docs[0] && Date.now() - new Date(docs[0].createdAt).getTime() > STALE_AFTER) {
    await payload.delete({ collection: LOCKS, where: { id: { equals: docs[0].id } } })
  }
  const lock = await createOnce(payload, LOCKS, { field: 'sender', value: sender })
  if (lock === null) {
    throw new ConflictError('The sender is busy with another mail. Try again in a moment.')
  }

  try {
    return await action()
  } finally {
    await payload.delete({ collection: LOCKS, id: lock })
  }
}
