import type { Payload, PayloadRequest } from 'payload'

import { CONTACTS, MESSAGES, SUPPRESSIONS } from '../constants'
import { createOnce } from '../ids'
import type { MailsContext } from '../options'
import { hashEmail } from '../token'
import type { ContactStatus, DocID } from '../types'

type Reason = Exclude<ContactStatus, 'active'>

const CANCELLED: Record<Reason, string> = { optedOut: 'The contact opted out.', bounced: 'The address bounced.' }

/** In a hook pass its `req`, so the query is part of the same transaction. */
export const isSuppressed = async (context: MailsContext, payload: Payload, email: string, req?: PayloadRequest) => {
  const { totalDocs } = await payload.count({
    collection: SUPPRESSIONS,
    where: { emailHash: { equals: hashEmail(context.secret, email) } },
    req
  })
  return totalDocs > 0
}

export const suppress = (payload: Payload, emailHash: string, reason: Reason, req?: PayloadRequest) =>
  createOnce(payload, SUPPRESSIONS, { field: 'emailHash', value: emailHash }, { data: { reason }, req })

/**
 * Writes the state of a message. It goes to the database directly: only these fields are written, so an
 * edit at the same time is not undone, and a message whose sender left the config can still be stopped.
 * The collection's own hooks keep everybody else away from these fields.
 */
export const writeState = (payload: Payload, id: DocID, data: Record<string, unknown>, req?: PayloadRequest) =>
  payload.db.updateOne({
    collection: MESSAGES, id, data: { ...data, updatedAt: new Date().toISOString() }, req, returning: false
  })

/** Cancels what is written but not sent. What slips through is refused by the checks at sending. */
export const cancelUnsent = async (
  payload: Payload,
  target: { contact: DocID } | { followUpOf: DocID },
  reason: string,
  req?: PayloadRequest
) => {
  const { docs } = await payload.find({
    collection: MESSAGES,
    where: {
      and: [
        'contact' in target ? { contact: { equals: target.contact } } : { followUpOf: { equals: target.followUpOf } },
        { status: { in: ['draft', 'approved'] } }
      ]
    },
    pagination: false,
    depth: 0,
    select: {},
    req
  })
  for (const { id } of docs) await writeState(payload, id, { status: 'cancelled', error: reason }, req)
}

/** What has to follow when a contact may not be mailed any more. */
export const afterTakenOff = async (
  context: MailsContext,
  payload: Payload,
  contact: { id: DocID; email: string },
  reason: Reason,
  req?: PayloadRequest
) => {
  await suppress(payload, hashEmail(context.secret, contact.email), reason, req)
  await cancelUnsent(payload, { contact: contact.id }, CANCELLED[reason], req)
}

/**
 * Takes a contact off every future mail. It writes the status directly, because it has to work also for
 * a contact that would not pass validation any more, e.g. when its language left the config.
 */
export const takeOff = async (
  context: MailsContext,
  payload: Payload,
  contact: { id: DocID; email: string },
  reason: Reason
) => {
  await afterTakenOff(context, payload, contact, reason)
  await payload.db.updateOne({
    collection: CONTACTS,
    id: contact.id,
    data: { status: reason, updatedAt: new Date().toISOString() },
    returning: false
  })
}

/**
 * The recipient used an opt-out link. The address it was sent to comes off first, which works also when
 * the contact was deleted. The contact follows with the address it has now: the person opted out.
 */
export const optOut = async (
  context: MailsContext,
  payload: Payload,
  { contact: id, emailHash }: { contact: DocID; emailHash: string }
) => {
  await suppress(payload, emailHash, 'optedOut')
  const { docs } = await payload.find({ collection: CONTACTS, where: { id: { equals: id } }, limit: 1, depth: 0 })
  if (docs[0]) await takeOff(context, payload, { id, email: docs[0].email }, 'optedOut')
}
