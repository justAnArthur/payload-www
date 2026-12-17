import type { Endpoint } from 'payload'
import { APIError } from 'payload'

import { assertAccess } from '../access'
import type { MailsContext } from '../options'
import { type MailDesign, renderMail } from '../render/renderMail'
import { createMediaUrl, optOutLinks } from '../send/prepare'
import { describeImage, readImage, toDataUrl } from '../send/images'
import type { FindingRow } from '../types'

const SAMPLE_FINDINGS: FindingRow[] = ['First', 'Second', 'Third'].map((ordinal) => ({
  title: `${ordinal} finding of the message`,
  observed: 'What was observed goes here.',
  sourceName: 'name of the source',
  sourceUrl: 'https://example.com'
}))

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
        optOutUrl: optOutLinks(context, language, { test: true }).page,
        mediaUrl: createMediaUrl(context, req.payload),
        design: true
      })
      return Response.json({ html, problems, open })
    }
  }
]

