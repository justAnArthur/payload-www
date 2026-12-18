import type { Payload } from 'payload'
import { NotFound } from 'payload'

import { CONTACTS, LOG, MAILS, MAX_COPIES, MESSAGES } from '../constants'
import type { MailsContext } from '../options'
import { identityProblems, type RenderedMail, renderMail, type MailDesign } from '../render/renderMail'
import { ruleProblems } from '../rules'
import { hashContent, hashEmail, normalizeEmail, type OptOutClaim, signOptOut } from '../token'
import type {
  Brand, ContactBasis, ContactStatus, DocID, FindingRow, KeyValueRow, MailKind, MessageStatus, Sender
} from '../types'
import type { ImageHashes } from './inline'
import { isSuppressed } from './suppression'

export type ContactDoc = {
  id: DocID
  name?: string | null
  email: string
  company?: string | null
  site?: string | null
  country?: string | null
  language: string
  source?: string | null
  basis: ContactBasis
  status: ContactStatus
  fields?: KeyValueRow[] | null
}

export type MailDoc = MailDesign & { id: DocID; kind: MailKind; brand: string; language?: string | null }

export type MessageDoc = {
  id: DocID
  mail?: DocID | null
  contact?: DocID | null
  sender: string
  status: MessageStatus
  cc?: { email?: string | null }[] | null
  values?: KeyValueRow[] | null
  findings?: FindingRow[] | null
  followUp?: { mail?: DocID | null; afterWorkingDays?: number | null } | null
  followUpOf?: DocID | null
  sendAfter?: string | null
  repliedAt?: string | null
  kind?: MailKind | null
  brand?: string | null
  language?: string | null
  to?: string | null
  subject?: string | null
  html?: string | null
  text?: string | null
  images?: ImageHashes | null
  approvedAt?: string | null
  approvedHash?: string | null
  providerId?: string | null
  updatedAt: string
}

const findOne = async <T>(
  payload: Payload,
  collection: string,
  id: DocID | null | undefined,
  options: { locale?: string; fallbackLocale?: false } = {}
): Promise<T | undefined> => {
  if (!id) return undefined
  const { docs } = await payload.find({ collection, where: { id: { equals: id } }, limit: 1, depth: 0, ...options })
  return docs[0] as T | undefined
}

export const loadMessage = async (payload: Payload, id: DocID): Promise<MessageDoc> => {
  const message = await findOne<MessageDoc>(payload, MESSAGES, id)
  if (!message) throw new NotFound()
  return message
}

export const createMediaUrl = (context: MailsContext, payload: Payload) => async (id: DocID) => {
  if (!context.mediaCollection) return null
  const file = await findOne<{ url?: string | null }>(payload, context.mediaCollection, id)
  return file?.url ? new URL(file.url, context.serverURL).href : null
}

/** The page for the link in the mail, and the address for the unsubscribe button of a mail program. */
export const optOutLinks = ({ optOut, secret }: MailsContext, language: string, claim: OptOutClaim) => {
  const token = signOptOut(secret, claim)
  return { page: optOut.page({ language, token }), oneClick: optOut.oneClick({ language, token }) }
}

export type Parties = { message: MessageDoc; contact: ContactDoc; sender: Sender }

/** The addresses that get a copy of the message. */
export const copiesOf = (message: Pick<MessageDoc, 'cc'>): string[] =>
  (message.cc ?? []).flatMap(({ email }) => (email?.trim() ? [normalizeEmail(email)] : []))

/** What keeps the copies of a message from going out. A copy is never left out in silence. */
export const copyProblems = async (
  context: MailsContext,
  payload: Payload,
  { cc, bcc, to }: { cc: string[]; bcc: readonly string[]; to: string }
): Promise<string[]> => {
  const problems: string[] = []
  // also here: a message may come from before the check, or from the database directly
  if (cc.length > MAX_COPIES) problems.push(`The message has ${cc.length} copies; at most ${MAX_COPIES} are allowed.`)
  if (cc.includes(to)) problems.push(`The copy goes to ${to}, the contact itself.`)
  for (const [kind, emails] of [['copy', cc], ['blind copy', bcc]] as const) {
    for (const email of emails) {
      if (await isSuppressed(context, payload, email)) problems.push(`The ${kind} to ${email} is on the suppression list.`)
    }
  }
  return problems
}

/** The people of a message, or the reasons why it has none. */
export const loadParties = async (
  context: MailsContext,
  payload: Payload,
  message: MessageDoc
): Promise<{ parties: Parties } | { problems: string[] }> => {
  const contact = await findOne<ContactDoc>(payload, CONTACTS, message.contact)
  const sender = context.senders[message.sender]
  if (contact && sender) return { parties: { message, contact, sender } }
  return {
    problems: [
      ...(contact ? [] : ['The contact does not exist any more.']),
      ...(sender ? [] : [`The sender "${message.sender}" is not in the config.`])
    ]
  }
}

/** Every rule on who may get what, with the state of this moment. */
export const checkRules = async (
  context: MailsContext,
  payload: Payload,
  { message, contact, sender }: Parties,
  { kind, brand }: { kind: MailKind; brand: string },
  now: Date
): Promise<string[]> => {
  const parent = await findOne<MessageDoc>(payload, MESSAGES, message.followUpOf)

  const lastCold = await payload.find({
    collection: LOG,
    where: {
      and: [
        // by address: it also finds the mails to a contact that was deleted and added again
        { recipientHash: { equals: hashEmail(context.secret, contact.email) } },
        { kind: { equals: 'cold' } },
        { type: { equals: 'message' } },
        { message: { not_equals: message.id } },
        ...(parent ? [{ message: { not_equals: parent.id } }] : [])
      ]
    },
    sort: '-at',
    limit: 1,
    depth: 0
  })
  const lastColdAt = lastCold.docs[0]?.at

  return [
    ...ruleProblems({
      kind,
      contact,
      suppressed: await isSuppressed(context, payload, contact.email),
      sender,
      mailBrand: brand,
      countries: context.countries,
      lastColdAt: lastColdAt ? new Date(lastColdAt) : undefined,
      coldPauseDays: context.coldPauseDays,
      parent,
      now
    }),
    ...(message.followUpOf && !parent ? ['The mail this one follows up does not exist any more.'] : [])
  ]
}

export type Prepared = RenderedMail & { kind: MailKind; brandKey: string; language: string; to: string; cc: string[]; hash: string }

/** Renders the message for its contact, in the contact's language. With `test`, the opt-out link does nothing. */
export const renderMessage = async (
  context: MailsContext,
  payload: Payload,
  { message, contact, sender }: Parties,
  { test, design }: {
    test: boolean
    /** The mail as it stands in a form, in the language of the contact, instead of the one saved. */
    design?: MailDoc
  }
): Promise<Prepared | { problems: string[] }> => {
  const labels = context.labels[contact.language]
  if (!labels) return { problems: [`The language of the contact, "${contact.language}", is not set up.`] }
  if (!message.mail) return { problems: ['The message has no mail.'] }

  const mail = design ?? (await findOne<MailDoc>(payload, MAILS, message.mail, {
    // a text missing in this language has to be seen as missing, not filled in another language
    ...(context.localized && { locale: contact.language, fallbackLocale: false as const })
  }))
  if (!mail) return { problems: ['The mail does not exist any more.'] }

  if (!context.localized && mail.language !== contact.language) {
    return { problems: [`The mail is in "${mail.language}", but the language of the contact is "${contact.language}".`] }
  }

  const brand: Brand | undefined = context.brands[mail.brand]
  if (!brand) return { problems: [`The brand "${mail.brand}" is not in the config.`] }

  const { kind } = mail
  const to = normalizeEmail(contact.email)
  const { page: link } = optOutLinks(
    context,
    contact.language,
    test ? { test: true } : { test: false, contact: contact.id, emailHash: hashEmail(context.secret, to) }
  )

  const rendered = await renderMail({
    mail,
    kind,
    language: contact.language,
    brand,
    labels,
    contact,
    values: message.values ?? [],
    findings: message.findings ?? [],
    sender: sender.from,
    optOutUrl: link,
    mediaUrl: createMediaUrl(context, payload),
    // only a copy that the contact sees needs the words; a blind one is the sender's own
    copied: copiesOf(message).length > 0
  })

  // a draft of the follow-up is made only after the send, so a mistake in it would show too late
  const followUp = context.localized ? undefined : await findOne<MailDoc>(payload, MAILS, message.followUp?.mail)
  const followUpProblems = followUp && followUp.language !== contact.language
    ? [`The follow-up mail is in "${followUp.language}", but the language of the contact is "${contact.language}".`]
    : []

  const copied = copiesOf(message).length > 0 || Boolean(sender.bcc?.length)
  // a test goes to the one who tests, without copies
  const unsent = copied && !test && !sender.transport.copies ? [`The transport "${sender.transport.name}" does not send copies.`] : []
  return {
    ...rendered,
    problems: [...rendered.problems, ...followUpProblems, ...unsent, ...identityProblems(rendered, { kind, brand, optOutUrl: link })],
    kind,
    brandKey: mail.brand,
    language: contact.language,
    to,
    cc: copiesOf(message),
    hash: hashContent({ kind, sender, to, cc: copiesOf(message), ...rendered })
  }
}

