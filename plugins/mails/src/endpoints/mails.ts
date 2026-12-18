import type { Endpoint, PayloadRequest } from 'payload'
import { APIError, NotFound } from 'payload'

import { assertAccess } from '../access'
import { MAILS, MESSAGES } from '../constants'
import { idOf } from '../ids'
import type { MailsContext } from '../options'
import { type MailDesign, renderMail } from '../render/renderMail'
import { brandsOf } from '../rules'
import { describeImage, readImage, toDataUrl } from '../send/images'
import { checkRules, copiesOf, copyProblems, createMediaUrl, loadParties, type MailDoc, type MessageDoc, optOutLinks, renderMessage } from '../send/prepare'
import type { ImageHashes } from '../send/inline'
import type { DocID, FindingRow } from '../types'

type Design = MailDesign & { brand?: string; language?: string }

/** What the preview shows; `note` says what it is, when that is not the form as it stands. */
export type Preview = {
  html?: string
  problems: string[]
  open: string[]
  note?: string
  textIn?: string[]
  /** Of an approved message whose images travel in the mail: their fingerprints at the approval. */
  images?: ImageHashes
  /** Who gets a copy of a picked message, as its review shows it. */
  cc?: string[]
  bcc?: readonly string[]
}

const STATES: Record<string, string> = {
  approved: 'approved', sending: 'being sent', sent: 'sent', failed: 'failed and needs a new approval',
  cancelled: 'cancelled, and needs a new approval when it is reopened'
}

const SAMPLE_CONTACT: Record<string, string> = {
  name: 'Jana Example', email: 'jana@studio.example', company: 'Studio Example', site: 'studio.example', country: 'SK',
  source: 'https://studio.example/contact'
}

const SAMPLE_FINDINGS: FindingRow[] = [
  { title: 'Visitors can order in one tap', observed: 'The button under each product leads nowhere yet. Pointed at the shop, it [could sell](https://example.com/) right away.' },
  { title: 'The page shows up a second sooner', observed: 'A smaller video at the top saves a second on a phone, where most visitors come from.' },
  { title: 'A new customer can call', observed: 'The phone number on the page looks like a sample. With the real one, a buyer gets through at once.' }
].map((finding) => ({ ...finding, sourceName: 'name of the source', sourceUrl: 'https://example.com/' }))

/** A sample contact, and for a value that each message brings its name: "pictureDay" as "picture day". */
const sampleOf = (language: string) => (path: string) => {
  const key = path.slice(path.lastIndexOf('.') + 1)
  if (path === 'contact.language') return language
  if (path === `contact.${key}` && SAMPLE_CONTACT[key]) return SAMPLE_CONTACT[key]
  return key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
}

/** The findings of the mail's latest message decide how many samples there are, and which have a source. */
const sampleFindings = async (req: PayloadRequest, mail: DocID | undefined): Promise<FindingRow[]> => {
  const { docs } = mail
    ? await req.payload.find({
        collection: MESSAGES, where: { mail: { equals: mail } }, sort: '-updatedAt', limit: 1, depth: 0, overrideAccess: false, user: req.user
      })
    : { docs: [] }
  const shape = (docs[0] as MessageDoc | undefined)?.findings
  if (!shape?.length) return SAMPLE_FINDINGS
  return shape.map(({ withoutSource }, index) => ({ ...SAMPLE_FINDINGS[index % SAMPLE_FINDINGS.length], withoutSource }))
}

/**
 * The languages in which the saved mail has a subject. Without `req`: Payload would set the locale of each query on
 * it, at the same time.
 */
const languagesWithText = async (context: MailsContext, req: PayloadRequest, id: DocID | undefined) => {
  if (!id || !context.localized) return undefined
  const found = await Promise.all(context.languages.map(async ({ code }) => {
    const { docs } = await req.payload.find({
      collection: MAILS, where: { id: { equals: id } }, locale: code, fallbackLocale: false, depth: 0, limit: 1,
      select: { subject: true }, overrideAccess: false, user: req.user
    })
    return (docs[0] as { subject?: string } | undefined)?.subject?.trim() ? [code] : []
  }))
  return found.flat()
}

/** The design filled for one message, as its review shows it. Reading it changes nothing. */
const previewOfMessage = async (
  context: MailsContext,
  req: PayloadRequest,
  { data, id, locale, message: messageId }: { data: Design; id?: DocID; locale?: string; message: DocID }
): Promise<Preview> => {
  // with the access of the person who asks: only those who may read messages see one
  const { docs } = await req.payload.find({
    collection: MESSAGES, where: { id: { equals: messageId } }, limit: 1, depth: 0, overrideAccess: false, user: req.user
  })
  const message = docs[0] as MessageDoc | undefined
  if (!message) throw new NotFound()
  if (id === undefined || String(idOf(message.mail as never)) !== String(id)) {
    throw new APIError('The message uses another mail.', 422, undefined, true)
  }

  // what was approved does not change any more: it is shown as it goes, or went, out
  if (message.html) {
    return {
      html: message.html,
      problems: [],
      open: [],
      images: message.images ?? undefined,
      cc: copiesOf(message),
      bcc: context.senders[message.sender]?.bcc,
      note: `This message is ${STATES[message.status] ?? message.status}. This is the mail as it was approved, and changes here do not reach it.`
    }
  }

  const loaded = await loadParties(context, req.payload, message)
  if ('problems' in loaded) return { problems: loaded.problems, open: [] }
  const { contact } = loaded.parties
  // the form holds the texts of one language; for a contact of another one the saved mail is shown
  const fromForm = !context.localized || contact.language === locale
  const design = fromForm ? ({ ...data, id: message.mail, kind: data.kind ?? 'cold', brand: data.brand } as MailDoc) : undefined

  const prepared = await renderMessage(context, req.payload, loaded.parties, { test: false, design })
  if (!('html' in prepared)) return { problems: prepared.problems, open: [] }
  const { html, kind, brandKey: brand, problems, cc, to } = prepared
  const { bcc } = loaded.parties.sender
  const rules = [
    ...(await checkRules(context, req.payload, loaded.parties, { kind, brand }, new Date())),
    ...(await copyProblems(context, req.payload, { cc, bcc: bcc ?? [], to }))
  ]
  const language = context.languages.find(({ code }) => code === contact.language)?.label ?? contact.language
  return {
    html,
    problems: [...rules, ...problems],
    open: [],
    cc,
    bcc,
    note: fromForm ? undefined : `The contact reads ${language}, so this is the saved mail in ${language}. Switch the language of the form to ${language} to see your changes.`
  }
}

export const mailEndpoints = (context: MailsContext): Endpoint[] => [
  {
    // for the two places that show a mail: the image as somebody gets it who is not signed in
    path: '/images',
    method: 'post',
    handler: async (req) => {
      await assertAccess(context.access.read, req)
      const { url } = ((await req.json?.()) ?? {}) as { url?: unknown }
      if (typeof url !== 'string') throw new APIError('`url` is missing.', 400, undefined, true)
      const result = await readImage(url, new URL(context.serverURL).origin, { signal: req.signal })
      return Response.json('problem' in result ? { problem: describeImage(url, result.problem) } : { data: toDataUrl(result), hash: result.hash })
    }
  },
  {
    path: '/render',
    method: 'post',
    handler: async (req) => {
      await assertAccess(context.access.read, req)
      const { data, locale, id, message } = ((await req.json?.()) ?? {}) as {
        data?: Design; locale?: string; id?: DocID; message?: DocID
      }
      if (!data || typeof data !== 'object') throw new APIError('`data` is missing.', 400, undefined, true)
      for (const [name, value] of Object.entries({ id, message })) {
        if (value !== undefined && value !== null && typeof value !== 'string' && typeof value !== 'number') {
          throw new APIError(`\`${name}\` has to be an id.`, 400, undefined, true)
        }
      }

      const brand = data.brand && Object.hasOwn(context.brands, data.brand) && context.brands[data.brand]
      if (!brand) throw new APIError('Pick a brand to see the mail.', 422, undefined, true)

      const textIn = await languagesWithText(context, req, id)
      if (message !== undefined && message !== null) {
        return Response.json({ ...(await previewOfMessage(context, req, { data, id, locale, message })), textIn })
      }

      const language = context.localized ? locale : data.language
      if (!language) throw new APIError('Pick a language to see the mail.', 422, undefined, true)
      const labels = Object.hasOwn(context.labels, language) && context.labels[language]
      if (!labels) throw new APIError(`The language "${language}" is not set up.`, 422, undefined, true)

      const sender = Object.values(context.senders).find((one) => brandsOf(one).includes(data.brand!))
      const { html, problems, open } = await renderMail({
        mail: data,
        kind: data.kind ?? 'cold',
        language,
        brand,
        labels,
        values: [],
        findings: await sampleFindings(req, id),
        sender: sender?.from,
        optOutUrl: optOutLinks(context, language, { test: true }).page,
        mediaUrl: createMediaUrl(context, req.payload),
        design: true,
        sample: sampleOf(language)
      })
      const preview: Preview = { html, problems, open, textIn }
      return Response.json(preview)
    }
  }
]
