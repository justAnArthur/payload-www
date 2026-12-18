import { createTransport } from 'nodemailer'

import { PACKAGE_NAME } from '../constants'
import { RecipientRejectedError } from '../errors'
import type { MailKind, MailTransport } from '../types'

/**
 * Bulk-mail services that also take SMTP. Cold mail goes one by one from a normal mailbox, never
 * through one of these: Resend bans it outright, and the rest are built for opted-in lists.
 */
const RELAYS = [
  'amazonaws.com', 'brevo.com', 'elasticemail.com', 'mailgun.org', 'mailjet.com', 'mandrillapp.com',
  'postmarkapp.com', 'resend.com', 'sendgrid.net', 'sendinblue.com', 'smtp2go.com', 'sparkpostmail.com'
]

const LOOPBACK = ['localhost', '127.0.0.1', '::1']

export type SmtpOptions = {
  host: string
  port: number
  /** Required, except for a catcher on this machine. */
  auth?:
    | { user: string; pass: string }
    | { type: 'OAuth2'; user: string; clientId: string; clientSecret: string; refreshToken: string }
}

/** Gmail has two names for its server and for its addresses. */
const mailboxOf = (server: string, user: string) =>
  `${server} as ${user.trim().toLowerCase()}`.replaceAll('googlemail.com', 'gmail.com')

/** The contact did not get the mail, for now or for another reason than a missing mailbox, but its copies did. */
class CopiesOnlyError extends Error {}

type SmtpError = Error & { responseCode?: number; response?: string; recipient?: string; rejectedErrors?: SmtpError[] }

/**
 * Whether the server says that the mailbox or its domain does not exist. 5.1.7 and 5.1.8 are about the sender, and
 * other codes refuse this one mail, or for now.
 */
const isGone = ({ responseCode, response = '' }: SmtpError) =>
  Boolean(responseCode && responseCode >= 500 && /\b5\.1\.(?:1|2|3|6|10)\b/.test(response))

/**
 * Sends through a mailbox's own SMTP server. The connection is always encrypted (TLS from the start on
 * port 465, STARTTLS on the others) and the certificate checked, except on this machine.
 */
export const smtpTransport = ({ host, port, auth }: SmtpOptions): MailTransport => {
  const server = host?.trim().toLowerCase().replace(/\.$/, '')
  if (!server) throw new Error(`[${PACKAGE_NAME}] smtpTransport: \`host\` is empty.`)
  if (!Number.isInteger(port) || port < 1) throw new Error(`[${PACKAGE_NAME}] smtpTransport: \`port\` is not a port.`)

  const local = LOOPBACK.includes(server)
  if (!local && !(auth && Object.values(auth).every(Boolean))) {
    throw new Error(`[${PACKAGE_NAME}] smtpTransport: \`auth\` for ${server} is missing or has an empty value.`)
  }

  const relay = RELAYS.some((domain) => server === domain || server.endsWith(`.${domain}`))
  const kinds: readonly MailKind[] = relay ? ['transactional', 'marketing'] : ['transactional', 'marketing', 'cold']

  const transporter = createTransport({
    host: server,
    port,
    secure: port === 465,
    requireTLS: !local && port !== 465,
    auth,
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 60_000
  })

  return {
    name: `smtp ${server}`,
    kinds,
    mailbox: auth ? mailboxOf(server, auth.user) : null,
    inlineImages: true,
    copies: true,
    send: async ({ kind, from, to, replyTo, cc, bcc, subject, html, text, headers, inlineImages = [] }) => {
      if (!kinds.includes(kind)) throw new Error(`${server} does not carry ${kind} mail.`)
      const refusalOf = (errors: SmtpError[]) => errors.find(({ recipient }) => recipient?.toLowerCase() === to.toLowerCase())

      try {
        const { messageId, rejected, rejectedErrors = [] } = await transporter.sendMail({
          from: { name: from.name, address: from.email },
          to,
          replyTo,
          cc,
          // nodemailer leaves it out of the headers
          bcc,
          subject,
          html,
          // mail programs drop `data:` images, so each one travels as an inline attachment
          attachDataUrls: true,
          attachments: inlineImages.map(({ contentId, ...image }) => ({ ...image, cid: contentId, contentDisposition: 'inline' })),
          text,
          headers
        })
        const refused = rejected.map((address) => address.toLowerCase())
        // the server took the copies but not the contact: they got it, the contact did not
        if (refused.includes(to.toLowerCase())) {
          const why = refusalOf(rejectedErrors as SmtpError[])
          const reason = `The server refused ${to}${why?.response ? ` (${why.response})` : ''}. The copies went out.`
          throw why && isGone(why) ? new RecipientRejectedError(reason, { cause: why }) : new CopiesOnlyError(reason, { cause: why })
        }
        return { id: messageId, refused }
      } catch (error) {
        if (error instanceof RecipientRejectedError || error instanceof CopiesOnlyError) throw error
        // when the server refused everybody, its error is of the last one, which may be a copy
        const { rejectedErrors } = error as SmtpError
        const why = rejectedErrors ? refusalOf(rejectedErrors) : (error as SmtpError)
        if (why && isGone(why)) throw new RecipientRejectedError(why.response ?? '', { cause: error })
        throw error
      }
    }
  }
}
