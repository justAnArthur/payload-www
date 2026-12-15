import type { PayloadRequest } from 'payload'
import { Forbidden } from 'payload'

import type { MailsAccess } from './types'

/** A user of the admin's own user collection who passes that collection's `access.admin`. */
export const canAccessAdmin: MailsAccess = async ({ req }) => {
  const { user, payload } = req
  if (!user || user.collection !== payload.config.admin.user) return false
  const adminAccess = payload.collections[user.collection]?.config.access?.admin
  return adminAccess ? Boolean(await adminAccess({ req })) : true
}

export const assertAccess = async (access: MailsAccess, req: PayloadRequest) => {
  // strictly `true`: a host function that returns a query by mistake must not open the endpoint
  if ((await access({ req })) !== true) throw new Forbidden(req.t)
}

/** For fields that only the plugin itself writes. */
export const pluginOnly = { create: () => false, update: () => false }
