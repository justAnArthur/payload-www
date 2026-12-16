import type { CollectionBeforeChangeHook } from 'payload'

export const populatePublishedAt: CollectionBeforeChangeHook = ({ data, operation, req }) => {
  if (operation === 'create' || operation === 'update') {
    // data, not req.data: a partial update leaves the field out of the request, and data has the stored date
    // a draft isn't published yet: the admin autosaves one long before it goes live
    if (req.data && !data.publishedAt && data._status !== 'draft') {
      const now = new Date()
      return {
        ...data,
        publishedAt: now
      }
    }
  }

  return data
}
