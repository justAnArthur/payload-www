import { PACKAGE_NAME } from '../constants'
import type { MailTransport } from '../types'

/**
 * Sends through Resend. It never carries cold mail: Resend's acceptable use policy wants an opt-in
 * from every recipient, also where the law does not (https://resend.com/legal/acceptable-use).
 */
export const resendTransport = ({ apiKey }: { apiKey: string }): MailTransport => {
  if (!apiKey?.trim()) throw new Error(`[${PACKAGE_NAME}] resendTransport: \`apiKey\` is empty.`)

  return {
    name: 'resend',
    kinds: ['transactional', 'marketing'],
    inlineImages: true,
    copies: true,
    send: async ({ kind, from, to, replyTo, cc, bcc, subject, html, text, headers, idempotencyKey, inlineImages }) => {
      // also here, so that a host that widens `kinds` by hand does not get past it
      if (kind === 'cold') throw new Error('Resend does not carry cold mail.')

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey
        },
        body: JSON.stringify({
          from: `"${from.name.replace(/["\\]/g, '')}" <${from.email}>`,
          to: [to],
          reply_to: replyTo,
          cc,
          bcc,
          subject,
          html,
          text,
          headers,
          attachments: inlineImages?.map(({ contentId, contentType, filename, content }) => ({
            content: content.toString('base64'), filename, content_type: contentType, content_id: contentId
          }))
        }),
        signal: AbortSignal.timeout(60_000)
      })

      if (!response.ok) throw new Error(`Resend answered ${response.status}: ${await response.text()}`)

      const { id } = (await response.json()) as { id?: string }
      if (!id) throw new Error('Resend accepted the request but returned no mail id.')
      return { id }
    }
  }
}
