import type { Payload, PayloadRequest } from 'payload'

import { CONTACTS, MESSAGES, SUPPRESSIONS } from '../constants'
import { createOnce } from '../ids'
import type { MailsContext } from '../options'
import { hashEmail } from '../token'
import type { DocID } from '../types'

type Reason = 'optedOut' | 'bounced'

export const isSuppressed = async (context: MailsContext, payload: Payload, email: string) => {
  const { totalDocs } = await payload.count({
    collection: SUPPRESSIONS,
    where: { emailHash: { equals: hashEmail(context.secret, email) } }
  })
  return totalDocs > 0
}

export const suppress = (payload: Payload, emailHash: string, reason: Reason) =>
  createOnce(payload, SUPPRESSIONS, { field: 'emailHash', value: emailHash }, { reason })

/** Cancels what is written but not sent. What slips through is refused by the checks at sending. */
export const cancelUnsent = (
  payload: Payload,
  target: { contact: DocID } | { followUpOf: DocID },
  reason: string,
  req?: PayloadRequest
) =>
  payload.update({
    collection: MESSAGES,
    where: {
      and: [
        'contact' in target ? { contact: { equals: target.contact } } : { followUpOf: { equals: target.followUpOf } },
        { status: { in: ['draft', 'approved'] } }
      ]
    },
    data: { status: 'cancelled', error: reason },
    req
  })

/**
 * Takes the address off every future mail. The list comes first: it alone already blocks the address,
 * also when the contact was deleted or got another address since.
 */
export const optOut = async (
  context: MailsContext,
  payload: Payload,
  { contact: id, emailHash }: { contact: DocID; emailHash: string }
) => {
  await suppress(payload, emailHash, 'optedOut')

  const { docs } = await payload.find({ collection: CONTACTS, where: { id: { equals: id } }, limit: 1, depth: 0 })
  const contact = docs[0]
  if (contact && contact.status !== 'optedOut' && hashEmail(context.secret, contact.email) === emailHash) {
    // the hook of the collection cancels what is waiting
    await payload.update({ collection: CONTACTS, id, data: { status: 'optedOut' } })
  }
}
