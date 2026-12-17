import type { Endpoint, PayloadRequest } from 'payload'
import { APIError } from 'payload'

import { assertAccess } from '../access'
import { routeId } from '../ids'
import type { MailsContext } from '../options'
import {
  type Actor, approveMessage, cancelMessage, markReplied, reopenMessage, reviewMessage, sendMessage, sendTest
} from '../send/actions'
import type { DocID, MailsAccess } from '../types'

type Action = (args: {
  req: PayloadRequest
  id: DocID
  actor: Actor
  body: Record<string, unknown>
}) => Promise<object | void>

const readBody = async (req: PayloadRequest): Promise<Record<string, unknown>> => {
  const text = await req.text?.()
  if (!text) return {}
  try {
    const body: unknown = JSON.parse(text)
    if (body && typeof body === 'object') return body as Record<string, unknown>
  } catch {
    // the same answer as for JSON that is not an object
  }
  throw new APIError('The body has to be a JSON object.', 400, undefined, true)
}

export const messageEndpoints = (context: MailsContext): Endpoint[] => {
  const { edit, read, send } = context.access

  const post = (name: string, access: MailsAccess, action: Action): Endpoint => ({
    path: `/:id/${name}`,
    method: 'post',
    handler: async (req) => {
      await assertAccess(access, req)
      const body = await readBody(req)
      const result = await action({ req, id: routeId(req), actor: req.user, body })
      return Response.json(result ?? { ok: true })
    }
  })

  return [
    {
      path: '/:id/review',
      method: 'get',
      handler: async (req) => {
        await assertAccess(read, req)
        return Response.json(await reviewMessage(context, req.payload, routeId(req)))
      }
    },
    post('test', edit, ({ req, id, actor, body }) => sendTest(context, req.payload, { id, actor, to: body.to })),
    post('approve', send, ({ req, id, actor, body }) =>
      approveMessage(context, req.payload, { id, actor, hash: body.hash, seen: body.images })
    ),
    post('send', send, ({ req, id, actor }) => sendMessage(context, req.payload, { id, actor })),
    post('reopen', send, ({ req, id }) => reopenMessage(req.payload, id)),
    post('cancel', send, ({ req, id }) => cancelMessage(req.payload, id)),
    post('replied', edit, ({ req, id }) => markReplied(req.payload, id))
  ]
}
