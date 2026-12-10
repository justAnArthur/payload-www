import { JobCancelledError, type PayloadRequest } from 'payload'

import { JOBS_SLUG } from '../review/jobsRegistered'
import { readStaleJobMinutes } from './cancelStaleTranslateJobs'

type JobId = number | string

// reads and writes outside the job's transaction, so they see and make committed state at once:
// the db adapter takes a partial req and joins a transaction only when it carries a `transactionID`
const noTransaction: Partial<PayloadRequest> = {}

/**
 * keeps a running job's `updatedAt` fresh while one of its tasks works, so a slow but live job is
 * never taken for a dead one: Payload itself only writes the job row between tasks. it beats a few
 * times per `staleJobMinutes`, and stops with the process when the run is killed.
 */
export const startJobHeartbeat = (req: PayloadRequest, jobId: JobId): (() => void) => {
  const intervalMs = Math.min(60_000, (readStaleJobMinutes(req) * 60_000) / 4)

  const timer = setInterval(() => {
    req.payload.db.updateJobs({ id: jobId, data: { updatedAt: new Date().toISOString() }, req: noTransaction, returning: false })
      .catch((error: unknown) => req.payload.logger.warn({ msg: `[translate] could not refresh job ${jobId}: ${String(error)}` }))
  }, intervalMs)

  return () => clearInterval(timer)
}

/**
 * throws Payload's `JobCancelledError` when the job was cancelled meanwhile, e.g. as stale while it
 * waited in a batch. called right before a job writes the document, so a cancelled job never
 * races the job that replaces it.
 */
export const assertJobNotCancelled = async (req: PayloadRequest, jobId: JobId) => {
  const job = await req.payload.db.findOne({
    collection: JOBS_SLUG,
    where: { id: { equals: jobId } },
    req: noTransaction
  }) as { error?: { cancelled?: boolean } | null } | null

  if (job?.error?.cancelled) throw new JobCancelledError(`translate job ${jobId} was cancelled; not writing its translation`)
}
