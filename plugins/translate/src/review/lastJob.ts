import type { PayloadRequest } from 'payload'

import { assertTranslateJobs, JOBS_SLUG } from './jobsRegistered'

type JobRow = {
  id: number | string
  input?: { collection?: string; global?: string; id?: number | string; toLocales?: string[] }
  completedAt?: string
  hasError?: boolean
  error?: unknown
  processing?: boolean
  createdAt?: string
}

/** the latest translate workflow that covered this entity and locale; null when none has yet */
export const loadLastJob = async (
  req: PayloadRequest,
  { collectionSlug, globalSlug, id }: { collectionSlug?: string; globalSlug?: string; id?: number | string },
  locale: string
) => {
  assertTranslateJobs(req)

  const { docs } = await req.payload.find({
    collection: JOBS_SLUG as never,
    sort: '-createdAt',
    limit: 100,
    depth: 0,
    overrideAccess: true,
    req
  })

  const job = (docs as unknown as JobRow[]).find(({ input }) =>
    input &&
    (globalSlug ? input.global === globalSlug : input.collection === collectionSlug && String(input.id) === String(id)) &&
    (!Array.isArray(input.toLocales) || input.toLocales.includes(locale))
  )

  if (!job) return null

  return {
    id: job.id,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
    processing: Boolean(job.processing),
    error: job.hasError ? (typeof job.error === 'string' ? job.error : JSON.stringify(job.error)) : undefined
  }
}
