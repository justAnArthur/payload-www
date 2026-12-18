import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

import type { DocID, MailKind, Sender } from './types'

const hmac = (secret: string, purpose: string, value: string) =>
  createHmac('sha256', secret).update(`${purpose}:${value}`).digest('base64url')

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** Keyed, so the suppression list cannot be turned back into addresses by guessing them. */
export const hashEmail = (secret: string, email: string) => hmac(secret, 'email', normalizeEmail(email))

export type OptOutClaim = { test: true } | { test: false; contact: DocID; emailHash: string }

export const signOptOut = (secret: string, claim: OptOutClaim) => {
  const body = Buffer.from(JSON.stringify(claim.test ? [] : [claim.contact, claim.emailHash])).toString('base64url')
  return `${body}.${hmac(secret, 'opt-out', body)}`
}

/** The signed claim, or `null` for anything that this secret did not sign. */
export const verifyOptOut = (secret: string, token: string): OptOutClaim | null => {
  const [body, signature, ...rest] = token.split('.')
  if (!body || !signature || rest.length > 0) return null

  const expected = Buffer.from(hmac(secret, 'opt-out', body))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null

  const [contact, emailHash] = JSON.parse(Buffer.from(body, 'base64url').toString()) as [DocID?, string?]
  return contact === undefined || emailHash === undefined ? { test: true } : { test: false, contact, emailHash }
}

/** Identifies exactly what was shown, so an approval counts for that and nothing else. */
export const hashContent = ({ kind, sender, to, cc = [], subject, html, text }: {
  kind: MailKind
  sender: Pick<Sender, 'from' | 'replyTo' | 'bcc'>
  to: string
  cc?: readonly string[]
  subject: string
  html: string
  text: string
}) => {
  const bcc = sender.bcc ?? []
  // without copies as before, so that an approval of an earlier version still counts; the order of `bcc` in the
  // config does not matter
  const copies = cc.length > 0 || bcc.length > 0 ? [[...cc], bcc.map(normalizeEmail).sort()] : []
  return createHash('sha256')
    .update(JSON.stringify([kind, sender.from.name, sender.from.email, sender.replyTo, to, subject, html, text, ...copies]))
    .digest('base64url')
}
