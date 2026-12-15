import { randomBytes } from 'node:crypto'

import type { Endpoint } from 'payload'
import { APIError } from 'payload'

import { assertAccess } from '../access'
import type { MailsContext } from '../options'
import { type MailDesign, renderMail } from '../render/renderMail'
import { createMediaUrl, optOutUrl } from '../send/prepare'
import type { FindingRow } from '../types'
import { page } from './page'

const SAMPLE_FINDINGS: FindingRow[] = ['First', 'Second', 'Third'].map((ordinal) => ({
  title: `${ordinal} finding of the message`,
  observed: 'What was observed goes here.',
  sourceName: 'name of the source',
  sourceUrl: 'https://example.com'
}))

/** Talks to Payload's live preview: it gets the form as it is being edited and shows the mail it makes. */
const PREVIEW_SCRIPT = `
const parent = window.opener ?? window.parent
const frame = document.querySelector('iframe')
const notes = document.querySelector('ul')
let timer, latest = 0

const show = async ({ data, locale }) => {
  const run = ++latest
  const response = await fetch('render', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ data, locale })
  })
  const result = await response.json()
  if (run !== latest) return
  const lines = response.ok
    ? [...result.problems, ...(result.open.length ? ['Filled for each contact: ' + result.open.join(', ')] : [])]
    : (result.errors ?? []).map(({ message }) => message)
  notes.replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })))
  if (response.ok) frame.srcdoc = result.html
}

window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.data?.type !== 'payload-live-preview' || !event.data.data) return
  clearTimeout(timer)
  timer = setTimeout(show, 250, event.data)
})
parent.postMessage({ type: 'payload-live-preview', ready: true }, location.origin)
`

export const mailEndpoints = (context: MailsContext): Endpoint[] => [
  {
    path: '/preview',
    method: 'get',
    handler: async (req) => {
      await assertAccess(context.access.read, req)
      const nonce = randomBytes(16).toString('base64')
      return page({
        title: 'Preview',
        // the mail's frame inherits this policy, so it has to let the brand's fonts and images load
        policy: `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-src 'self'; `
          + "style-src 'unsafe-inline' https:; font-src https:; img-src https: http: data:; frame-ancestors 'self'",
        body: `<style>
          body { margin: 0; display: flex; flex-direction: column; height: 100vh }
          ul { margin: 0; padding: 8px 12px 8px 28px; font: 12px/18px sans-serif; background: #fff7d6; color: #4a3b00 }
          ul:empty { display: none }
          iframe { flex: 1; border: 0; width: 100% }
        </style><ul></ul><iframe sandbox title="Mail"></iframe><script type="module" nonce="${nonce}">${PREVIEW_SCRIPT}</script>`
      })
    }
  },
  {
    path: '/render',
    method: 'post',
    handler: async (req) => {
      await assertAccess(context.access.read, req)
      const { data, locale } = ((await req.json?.()) ?? {}) as { data?: MailDesign & { brand?: string; language?: string }; locale?: string }
      if (!data || typeof data !== 'object') throw new APIError('`data` is missing.', 400, undefined, true)

      const brand = data.brand && Object.hasOwn(context.brands, data.brand) && context.brands[data.brand]
      if (!brand) throw new APIError('Pick a brand to see the mail.', 422, undefined, true)

      const language = context.localized ? locale : data.language
      if (!language) throw new APIError('Pick a language to see the mail.', 422, undefined, true)
      const labels = Object.hasOwn(context.labels, language) && context.labels[language]
      if (!labels) throw new APIError(`The language "${language}" is not set up.`, 422, undefined, true)

      const { html, problems, open } = await renderMail({
        mail: data,
        kind: data.kind ?? 'cold',
        language,
        brand,
        labels,
        values: [],
        findings: SAMPLE_FINDINGS,
        optOutUrl: optOutUrl(context, language, { test: true }),
        mediaUrl: createMediaUrl(context, req.payload),
        design: true
      })
      return Response.json({ html, problems, open })
    }
  }
]

