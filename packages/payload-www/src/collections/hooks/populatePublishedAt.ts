import type { CollectionBeforeChangeHook } from 'payload'

/**
 * Dates a document without a `publishedAt` when it is published. A draft stays undated: the admin
 * autosaves one long before it goes live. A document created or updated as published through the
 * local API (an import, a seed) is left as given, but a draft published there (a scheduled
 * publish) is dated.
 */
export const populatePublishedAt: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  if (operation !== 'create' && operation !== 'update') return data
  // data, not req.data: a partial update leaves the field out of the request, and data has the stored date
  if (data.publishedAt || data._status === 'draft') return data

  const publishesDraft = originalDoc?._status === 'draft' && data._status === 'published'
  return req.data || publishesDraft ? { ...data, publishedAt: new Date() } : data
}
