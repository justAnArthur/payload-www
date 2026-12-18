import type { Payload, Where } from 'payload'
import { APIError } from 'payload'

import { CONTACTS, LOG, MESSAGES } from '../constants'
import { ConflictError, MailBlockedError, NotNowError, RecipientRejectedError, SendFailedError } from '../errors'
import type { MailsContext } from '../options'
import { addWorkingDays, capacityProblem, transportProblems } from '../rules'
import { hashContent, hashEmail, normalizeEmail } from '../token'
import type { DocID, MailKind, MessageStatus, OutgoingMail, Sender } from '../types'
import { loadImages } from './images'
import { changedImages, hashesOf, type ImageHashes, loadApproved, loadInline, putInline } from './inline'
import { STALE_AFTER, withLock } from './lock'
import { identityProblems } from '../render/renderMail'
import { checkRules, copiesOf, copyProblems, loadMessage, loadParties, type MessageDoc, optOutLinks, type Parties, renderMessage } from './prepare'
import { cancelUnsent, isSuppressed, takeOff, writeState } from './suppression'

/** Who acts, for the log. Empty when the scheduled job does. */
export type Actor = { email?: string | null } | null

const DAY = 24 * 60 * 60 * 1000
const SEND_TIMEOUT = 2 * 60 * 1000

const assertStatus = (message: MessageDoc, allowed: MessageStatus[]) => {
  if (!allowed.includes(message.status)) {
    throw new ConflictError(`The message is "${message.status}"; this needs ${allowed.join(' or ')}.`)
  }
}

/** Runs `action` on the message while nobody else can change its state. */
const locked = async <T>(payload: Payload, id: DocID, action: (message: MessageDoc) => Promise<T>): Promise<T> => {
  const { sender } = await loadMessage(payload, id)
  return withLock(payload, `sender:${sender}`, async () => {
    const message = await loadMessage(payload, id)
    if (message.sender !== sender) throw new ConflictError('The message changed. Try again.')
    return action(message)
  })
}

const partiesOrThrow = async (context: MailsContext, payload: Payload, message: MessageDoc): Promise<Parties> => {
  const loaded = await loadParties(context, payload, message)
  if ('problems' in loaded) throw new MailBlockedError(loaded.problems)
  return loaded.parties
}

const deliver = async ({ transport }: Sender, mail: OutgoingMail) => {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The server did not answer in time.')), SEND_TIMEOUT)
  })
  try {
    return await Promise.race([transport.send(mail), timeout])
  } finally {
    clearTimeout(timer)
  }
}

export type Review = {
  status: MessageStatus
  kind?: MailKind
  to?: string
  from?: string
  replyTo?: string
  cc?: string[]
  bcc?: readonly string[]
  subject?: string
  html?: string
  text?: string
  /** What an approval has to send back. Only on a draft that may be approved. */
  hash?: string
  /** Fingerprints of the approved images, when they travel in the mail. */
  images?: ImageHashes
  problems: string[]
}

/** What the contact will get, or got, and everything that stands in the way. */
export const reviewMessage = async (
  context: MailsContext,
  payload: Payload,
  id: DocID,
  now = new Date()
): Promise<Review> => {
  const message = await loadMessage(payload, id)
  const { status } = message

  if (message.html) {
    const { kind, to, subject, html, text } = message
    const sender = context.senders[message.sender]
    return {
      status,
      kind: kind ?? undefined,
      from: sender && `${sender.from.name} <${sender.from.email}>`,
      replyTo: sender?.replyTo,
      to: to ?? undefined,
      cc: copiesOf(message),
      // what the config says now; the send stops when it is not what was approved
      bcc: sender?.bcc,
      subject: subject ?? undefined,
      html,
      text: text ?? undefined,
      images: message.images ?? undefined,
      problems: []
    }
  }

  const loaded = await loadParties(context, payload, message)
  if ('problems' in loaded) return { status, problems: loaded.problems }

  const { parties } = loaded
  const { replyTo } = parties.sender
  const from = `${parties.sender.from.name} <${parties.sender.from.email}>`
  const prepared = await renderMessage(context, payload, parties, { test: false })
  if (!('html' in prepared)) return { status, from, problems: prepared.problems }

  const { kind, brandKey: brand, to, cc, subject, html, text, hash } = prepared
  const { bcc } = parties.sender
  const problems = [
    ...(await checkRules(context, payload, parties, { kind, brand }, now)),
    ...(await copyProblems(context, payload, { cc, bcc: bcc ?? [], to })),
    ...prepared.problems
  ]
  return { status, kind, from, replyTo, to, cc, bcc, subject, html, text, hash: problems.length === 0 ? hash : undefined, problems }
}

/** The mail as it would be approved now. Throws when it may not be, or is not the one with `hash`. */
const prepareApproval = async (context: MailsContext, payload: Payload, message: MessageDoc, hash: unknown, now: Date) => {
  assertStatus(message, ['draft'])
  const parties = await partiesOrThrow(context, payload, message)
  const prepared = await renderMessage(context, payload, parties, { test: false })
  if (!('html' in prepared)) throw new MailBlockedError(prepared.problems)

  const { kind, brandKey: brand, cc, to } = prepared
  const problems = [
    ...(await checkRules(context, payload, parties, { kind, brand }, now)),
    ...(await copyProblems(context, payload, { cc, bcc: parties.sender.bcc ?? [], to })),
    ...prepared.problems
  ]
  if (problems.length > 0) throw new MailBlockedError(problems)
  if (hash !== prepared.hash) throw new ConflictError('The mail changed since you saw it. Look at it again.')
  return prepared
}

/**
 * Freezes the mail as it stands. `hash` is the one from the review the person saw; when the mail, the
 * contact or the values changed since, the approval is refused. `seen` has the fingerprints of the images that were
 * shown; it counts when they travel in the mail, since what goes out is then up to this approval.
 */
export const approveMessage = async (
  context: MailsContext,
  payload: Payload,
  { id, hash, seen, actor, now }: { id: DocID; hash: unknown; seen?: unknown; actor: Actor; now?: Date }
) => {
  // before the lock: a slow image must not hold up the other mails of the sender. The same hash below means the
  // same HTML, so also the same images
  const { images: sources } = await prepareApproval(context, payload, await loadMessage(payload, id), hash, now ?? new Date())
  const { images, problems } = await (context.inlineImages ? loadInline : loadImages)(context, sources)
  if (problems.length > 0) throw new MailBlockedError(problems)
  if (context.inlineImages && changedImages(images, seen).length > 0) {
    throw new ConflictError('An image changed since you saw it. Look at the mail again.')
  }

  await locked(payload, id, async (message) => {
    // not the time of the request: the images may have taken a while
    const at = now ?? new Date()
    const { kind, brandKey, language, to, subject, html, text } = await prepareApproval(context, payload, message, hash, at)
    await writeState(payload, id, {
      status: 'approved',
      kind,
      brand: brandKey,
      language,
      to,
      subject,
      html,
      text,
      images: context.inlineImages ? hashesOf(images) : null,
      approvedAt: at.toISOString(),
      approvedBy: actor?.email,
      approvedHash: hash,
      error: null
    })
  })
}

const FROZEN = [
  'kind', 'brand', 'language', 'to', 'subject', 'html', 'text', 'images', 'approvedAt', 'approvedBy', 'approvedHash', 'error'
] as const

/** Back to a draft that can be changed. It needs a new approval. */
export const reopenMessage = (payload: Payload, id: DocID) =>
  locked(payload, id, async (message) => {
    assertStatus(message, ['approved', 'failed', 'cancelled'])
    await writeState(payload, id, { status: 'draft', ...Object.fromEntries(FROZEN.map((field) => [field, null])) })
  })

export const cancelMessage = (payload: Payload, id: DocID, now = new Date()) =>
  locked(payload, id, async (message) => {
    // `sending` for longer than any send takes: the process died, and only a person can say what happened
    const stuck = message.status === 'sending' && now.getTime() - new Date(message.updatedAt).getTime() > STALE_AFTER
    if (!stuck) assertStatus(message, ['draft', 'approved', 'failed'])
    await writeState(payload, id, { status: 'cancelled', error: stuck ? 'Cancelled while sending; it may have gone out.' : null })
  })

/** The contact answered: the follow-up must not go. */
export const markReplied = (payload: Payload, id: DocID, now = new Date()) =>
  locked(payload, id, async (message) => {
    assertStatus(message, ['sent'])
    await writeState(payload, id, { repliedAt: now.toISOString() })
    await cancelUnsent(payload, { followUpOf: id }, 'The contact replied.')
  })

const latestAttempts = async (payload: Payload, sender: string, now: Date) => {
  const ofSender: Where[] = [{ sender: { equals: sender } }, { type: { equals: 'message' } }]
  const { totalDocs: sentLastDay } = await payload.count({
    collection: LOG,
    where: { and: [...ofSender, { at: { greater_than: new Date(now.getTime() - DAY).toISOString() } }] }
  })
  const { docs } = await payload.find({
    collection: LOG,
    where: { and: [...ofSender, { kind: { equals: 'cold' } }] },
    sort: '-at',
    limit: 1,
    depth: 0
  })
  return { sentLastDay, lastColdAt: docs[0]?.at ? new Date(docs[0].at) : undefined }
}

/** When this approval was used already: one approval is good for one attempt. */
const attemptSince = async (payload: Payload, { id, approvedAt }: MessageDoc): Promise<string | undefined> => {
  const { docs } = await payload.find({
    collection: LOG,
    where: {
      and: [
        { message: { equals: id } },
        { type: { equals: 'message' } },
        ...(approvedAt ? [{ at: { greater_than_equal: approvedAt } }] : [])
      ]
    },
    limit: 1,
    depth: 0
  })
  return docs[0]?.at
}

const createFollowUp = async (payload: Payload, { message, contact }: Parties, now: Date) => {
  if (!message.followUp?.mail) return
  await payload.create({
    collection: MESSAGES,
    context: { followUpOf: message.id },
    data: {
      mail: message.followUp.mail,
      contact: contact.id,
      sender: message.sender,
      cc: message.cc?.map(({ email }) => ({ email })),
      values: message.values?.map(({ key, value }) => ({ key, value })),
      findings: message.findings?.map(({ title, observed, sourceName, sourceUrl, withoutSource }) => ({
        title, observed, sourceName, sourceUrl, withoutSource
      })),
      sendAfter: addWorkingDays(now, message.followUp.afterWorkingDays ?? 5).toISOString()
    }
  })
}

/** Headers that put a follow-up into the thread of the first mail. */
const threadHeaders = async (payload: Payload, { followUpOf }: MessageDoc): Promise<Record<string, string>> => {
  if (!followUpOf) return {}
  const { providerId } = await loadMessage(payload, followUpOf)
  return providerId?.startsWith('<') ? { 'In-Reply-To': providerId, References: providerId } : {}
}

/** Lets mail programs show their own unsubscribe button. The second header makes it work with one click. */
const optOutHeaders = (kind: MailKind, link: string): Record<string, string> =>
  kind === 'transactional'
    ? {}
    : { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }

/** Why an approved mail has to wait, or `null` when it may go now. */
const waitReason = async (payload: Payload, message: MessageDoc, { kind, sender }: { kind: MailKind; sender: Sender }, now: Date) => {
  if (message.sendAfter && new Date(message.sendAfter) > now) return `This mail is due on ${message.sendAfter}.`
  return capacityProblem({ kind, sender, ...(await latestAttempts(payload, message.sender, now)), now })
}

/** The images that travel in an approved mail, with the approval they were loaded for. */
type Loaded = Awaited<ReturnType<typeof loadApproved>> & { approvedAt?: string | null }

const loadForSend = async (context: MailsContext, payload: Payload, message: MessageDoc, now: Date): Promise<Loaded | undefined> => {
  const { status, kind, images, approvedAt } = message
  if (status !== 'approved' || !images) return undefined
  // first, so that the job does not load the images of every waiting mail each time
  const sender = context.senders[message.sender]
  const wait = kind && sender && (await waitReason(payload, message, { kind, sender }, now))
  if (wait) throw new NotNowError(wait)
  return { ...(await loadApproved(context, images)), approvedAt }
}

/**
 * Sends one approved message. Every rule is checked again here, because days may lie between the
 * approval and this moment.
 */
export const sendMessage = async (
  context: MailsContext,
  payload: Payload,
  { id, actor, now }: { id: DocID; actor: Actor; now?: Date }
) => {
  // before the lock: a slow image must not hold up the other mails of the sender
  const loaded = await loadForSend(context, payload, await loadMessage(payload, id), now ?? new Date())
  return locked(payload, id, (message) =>
    // two senders must not write to one contact at the same moment, each not seeing the other's mail
    withLock(payload, `contact:${message.contact}`, () =>
      sendLocked(context, payload, message, { actor, loaded, now: now ?? new Date() })
    )
  )
}

const sendLocked = async (
  context: MailsContext,
  payload: Payload,
  message: MessageDoc,
  { actor, loaded: images, now }: { actor: Actor; loaded?: Loaded; now: Date }
): Promise<void> => {
  const { id } = message
  assertStatus(message, ['approved'])
  // approved again while the images loaded, with other ones or with links
  if ((message.images || images) && images?.approvedAt !== message.approvedAt) throw new ConflictError('The message changed. Try again.')

  const block = async (problems: string[]): Promise<never> => {
    await writeState(payload, id, { status: 'failed', error: problems.join(' ') })
    throw new MailBlockedError(problems)
  }

  const loaded = await loadParties(context, payload, message)
  if ('problems' in loaded) return block(loaded.problems)
  const { contact, sender } = loaded.parties
  const { kind, to, subject, html, text, brand, language } = message
  if (!kind || !to || !subject || !html || !text || !brand || !language) return block(['The approved mail is not complete.'])

  if (!context.brands[brand]) return block([`The brand "${brand}" is not in the config.`])

  const used = await attemptSince(payload, message)
  if (used) return block([`This approval was used already, on ${used}. Look at the send log.`])

  // before the rest: the opt-out link holds the language too, so it would be reported as missing
  if (language !== contact.language) return block(['The language of the contact changed since the approval.'])
  if (!context.labels[language]) return block([`The language "${language}" is not set up any more.`])

  const emailHash = hashEmail(context.secret, to)
  const links = optOutLinks(context, language, { test: false, contact: contact.id, emailHash })
  const problems = [
    ...(await checkRules(context, payload, loaded.parties, { kind, brand }, now)),
    // again, since the config may differ from when it was approved
    ...identityProblems({ html, text }, { kind, brand: context.brands[brand], optOutUrl: links.page })
  ]
  if (normalizeEmail(contact.email) !== to) problems.push('The address of the contact changed since the approval.')
  const cc = copiesOf(message)
  problems.push(...(await copyProblems(context, payload, { cc, bcc: sender.bcc ?? [], to })))
  if (message.approvedHash !== hashContent({ kind, sender, to, cc, subject, html, text })) {
    problems.push('The sender, its blind copies or the copies changed since the approval.')
  }
  if (images) problems.push(...images.problems)
  if ((cc.length > 0 || sender.bcc?.length) && !sender.transport.copies) {
    problems.push(`The transport "${sender.transport.name}" does not send copies.`)
  }
  if (images && !sender.transport.inlineImages) problems.push(`The transport "${sender.transport.name}" does not send images in a mail.`)
  if (problems.length > 0) return block(problems)

  const wait = await waitReason(payload, message, { kind, sender }, now)
  if (wait) throw new NotNowError(wait)

  const mail: OutgoingMail = {
    kind,
    from: sender.from,
    to,
    replyTo: sender.replyTo,
    ...(cc.length > 0 && { cc }),
    ...(sender.bcc?.length && { bcc: [...sender.bcc] }),
    subject,
    ...(images ? putInline(html, images.images) : { html }),
    text,
    // a mail program of a copy, blind or not, would show a button that takes the contact off with one click
    headers: { ...(cc.length === 0 && !sender.bcc?.length && optOutHeaders(kind, links.oneClick)), ...(await threadHeaders(payload, message)) },
    idempotencyKey: `${MESSAGES}-${id}-${message.updatedAt}`
  }

  // both written before the call: a crash now leaves `sending`, which nothing sends again
  const log = await payload.create({
    collection: LOG,
    data: {
      type: 'message', at: now.toISOString(), sender: message.sender, kind, message: id, contact: contact.id,
      recipientHash: emailHash, by: actor?.email, outcome: 'started'
    }
  })
  await writeState(payload, id, { status: 'sending' })

  let providerId: string
  let refused: string[] = []
  try {
    ;({ id: providerId, refused = [] } = await deliver(sender, mail))
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    await payload.update({ collection: LOG, id: log.id, data: { outcome: 'failed', error: reason } })
    await writeState(payload, id, { status: 'failed', error: reason })
    if (error instanceof RecipientRejectedError) {
      await takeOff(context, payload, contact, 'bounced')
    }
    throw new SendFailedError(reason)
  }

  await writeState(payload, id, { status: 'sent', sentAt: now.toISOString(), providerId })
  // the mail went to the contact; what a copy did not get is kept with the attempt
  const lost = refused.length > 0 ? `The server refused the copy to ${refused.join(', ')}.` : undefined
  await payload.update({ collection: LOG, id: log.id, data: { outcome: 'sent', providerId, error: lost } })
  await createFollowUp(payload, loaded.parties, now)
}

/**
 * Sends the message as it stands to the person testing it, or to a listed test address. The rules on
 * the contact do not apply, since the contact gets nothing; missing values and the transport do.
 *
 * An address that is a contact is refused: users can often change their own address, and a test must not
 * be a way to write to somebody without an approval.
 */
export const sendTest = async (
  context: MailsContext,
  payload: Payload,
  { id, to, actor, now = new Date() }: { id: DocID; to?: unknown; actor: Actor; now?: Date }
): Promise<{ to: string }> => {
  const allowed = [actor?.email, ...context.testRecipients].flatMap((email) => (email ? [normalizeEmail(email)] : []))
  const recipient = typeof to === 'string' && to.trim() ? normalizeEmail(to) : allowed[0]
  if (!recipient || !allowed.includes(recipient)) {
    throw new APIError('A test may only go to your own address or one in `testRecipients`.', 403, undefined, true)
  }

  const { totalDocs: contacts } = await payload.count({
    collection: CONTACTS,
    where: { email: { equals: recipient } }
  })
  if (contacts > 0 || (await isSuppressed(context, payload, recipient))) {
    throw new APIError('A test cannot go to a contact or a suppressed address.', 403, undefined, true)
  }

  const message = await loadMessage(payload, id)
  const parties = await partiesOrThrow(context, payload, message)
  const prepared = await renderMessage(context, payload, parties, { test: true })
  if (!('html' in prepared)) throw new MailBlockedError(prepared.problems)

  const { sender, contact } = parties
  const { kind, subject, html, text } = prepared
  const problems = [...transportProblems(kind, sender), ...prepared.problems]
  if (problems.length > 0) throw new MailBlockedError(problems)

  const inline = context.inlineImages ? await loadInline(context, prepared.images) : undefined
  if (inline && inline.problems.length > 0) throw new MailBlockedError(inline.problems)

  const log = await payload.create({
    collection: LOG,
    data: {
      type: 'test', at: now.toISOString(), sender: message.sender, kind, message: id, to: recipient,
      by: actor?.email, outcome: 'started'
    }
  })
  try {
    const { id: providerId } = await deliver(sender, {
      kind,
      from: sender.from,
      to: recipient,
      replyTo: sender.replyTo,
      subject: `[Test] ${subject}`,
      ...(inline ? putInline(html, inline.images) : { html }),
      text,
      headers: optOutHeaders(kind, optOutLinks(context, contact.language, { test: true }).oneClick),
      idempotencyKey: `${LOG}-${log.id}`
    })
    await payload.update({ collection: LOG, id: log.id, data: { outcome: 'sent', providerId } })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    await payload.update({ collection: LOG, id: log.id, data: { outcome: 'failed', error: reason } })
    throw new SendFailedError(reason)
  }
  return { to: recipient }
}

/**
 * Sends the approved messages that are due, oldest approval first, as far as caps and spacing allow.
 * For cold mail that is at most one per sender and run.
 */
export const sendDue = async (context: MailsContext, payload: Payload, now?: Date) => {
  const { docs } = await payload.find({
    collection: MESSAGES,
    where: {
      and: [
        { status: { equals: 'approved' } },
        { or: [{ sendAfter: { exists: false } }, { sendAfter: { less_than_equal: (now ?? new Date()).toISOString() } }] }
      ]
    },
    sort: 'approvedAt',
    pagination: false,
    depth: 0,
    select: {}
  })

  const result = { sent: 0, failed: 0, waiting: 0 }
  for (const { id } of docs) {
    try {
      // without `now` each mail has its own time: the ones before it may have taken minutes
      await sendMessage(context, payload, { id, actor: null, now })
      result.sent++
    } catch (error) {
      // both are kept on the message and in the log; anything else is a fault and stops the job
      if (error instanceof MailBlockedError || error instanceof SendFailedError) result.failed++
      else if (error instanceof NotNowError || error instanceof ConflictError) result.waiting++
      else throw error
    }
  }
  return result
}
