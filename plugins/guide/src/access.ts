import type { PayloadRequest } from 'payload'

/**
 * Whether the request's user may use the admin, by the same rule Payload uses for
 * `permissions.canAccessAdmin`: a user of the admin user collection (`admin.user`) who passes that
 * collection's `access.admin`, if it has one.
 */
export const canAccessAdmin = async (req: PayloadRequest): Promise<boolean> => {
  const { user, payload } = req
  if (!user || user.collection !== payload.config.admin.user) return false
  const adminAccess = payload.collections[user.collection]?.config.access?.admin
  return adminAccess ? Boolean(await adminAccess({ req })) : true
}
