import type { Endpoint, PayloadRequest } from 'payload'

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

export const messageEndpoints = (context: MailsContext): Endpoint[] => {
  const { edit, read, send } = context.access

  const post = (name: string, access: MailsAccess, action: Action): Endpoint => ({
    path: `/:id/${name}`,
    method: 'post',
    handler: async (req) => {
      await assertAccess(access, req)
      const text = await req.text?.()
      const body = text ? (JSON.parse(text) as Record<string, unknown>) : {}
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
      approveMessage(context, req.payload, { id, actor, hash: body.hash })
    ),
    post('send', send, ({ req, id, actor }) => sendMessage(context, req.payload, { id, actor })),
    post('reopen', send, ({ req, id }) => reopenMessage(req.payload, id)),
    post('cancel', send, ({ req, id }) => cancelMessage(req.payload, id)),
    post('replied', edit, ({ req, id }) => markReplied(req.payload, id))
  ]
}
