import type { Endpoint, PayloadRequest } from 'payload'

import { BUILT_IN_LABELS } from '../labels'
import type { MailsContext } from '../options'
import { optOut } from '../send/suppression'
import { verifyOptOut } from '../token'
import { escapeHtml, page } from './page'

const PATH = '/opt-out/:language/:token'

/**
 * Open to everybody, since the recipient has no account: the signed token is the permission, and all it
 * allows is to take its own address off. GET changes nothing, because mail scanners open each link.
 */
export const optOutEndpoints = (context: MailsContext): Endpoint[] => {
  const read = (req: PayloadRequest) => {
    const { language, token } = req.routeParams as { language: string; token: string }
    // a mail already sent keeps its language, also when that left the config
    const labels = { ...BUILT_IN_LABELS, ...context.labels }
    const code = Object.hasOwn(labels, language) ? language : context.languages[0].code
    return { language: code, labels: labels[code], claim: verifyOptOut(context.secret, token) }
  }

  const show = ({ language, labels }: ReturnType<typeof read>, text: string, { button = false, status = 200 } = {}) =>
    page({
      title: labels.optOutTitle,
      language,
      status,
      policy: "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      body: `<style>
        main { max-width: 420px; margin: 18vh auto; padding: 0 20px; font: 16px/25px system-ui, sans-serif; color: #18181b }
        button { padding: 12px 20px; border: 0; border-radius: 999px; background: #18181b; color: #fff; font: inherit; cursor: pointer }
      </style><main><h1>${escapeHtml(labels.optOutTitle)}</h1><p>${escapeHtml(text)}</p>${
        button ? `<form method="post"><button>${escapeHtml(labels.optOutButton)}</button></form>` : ''
      }</main>`
    })

  return [
    {
      path: PATH,
      method: 'get',
      handler: (req) => {
        const request = read(req)
        const { claim, labels } = request
        if (!claim) return show(request, labels.optOutInvalid, { status: 400 })
        return claim.test ? show(request, labels.optOutTest) : show(request, labels.optOutQuestion, { button: true })
      }
    },
    {
      path: PATH,
      method: 'post',
      handler: async (req) => {
        const request = read(req)
        const { claim, labels } = request
        if (!claim) return show(request, labels.optOutInvalid, { status: 400 })
        if (claim.test) return show(request, labels.optOutTest)
        await optOut(context, req.payload, claim)
        return show(request, labels.optOutDone)
      }
    }
  ]
}
