import type { PayloadRequest, Where } from 'payload'

import { JOBS_SLUG } from '../review/jobsRegistered'
import { recordTranslationFailure } from '../review/recordTranslationStatus'
import { TRANSLATE_TASK_SLUG, TRANSLATE_WORKFLOW_SLUG } from './constants'

/**
 * Payload writes a job's row when it starts and after every task, and the translate task refreshes
 * it while it works (see `startJobHeartbeat`), so `updatedAt` is the job's last sign of life
 */
export const DEFAULT_STALE_JOB_MINUTES = 15

type JobRow = {
  id: number | string
  hasError?: boolean
  error?: { cancelled?: boolean } | null
  input?: { collection?: string; global?: string; id?: number | string; toLocales?: string[]; toLocale?: string }
  log?: { taskSlug?: string; state?: string; input?: { toLocale?: string } }[] | null
}

/** locales whose task finished before the job stopped; each already recorded its own result */
const finishedLocales = (job: JobRow) => new Set(
  (job.log ?? [])
    .filter((entry) => entry.taskSlug === TRANSLATE_TASK_SLUG && entry.state === 'succeeded')
    .map((entry) => entry.input?.toLocale)
)

export const readStaleJobMinutes = (req: PayloadRequest): number =>
  req.payload.config.custom?.translator?.staleJobMinutes ?? DEFAULT_STALE_JOB_MINUTES

/**
 * cancels translate jobs still marked `processing` with no progress for `staleJobMinutes`.
 * a job whose function was killed mid-run (a serverless timeout, a crash, a deploy) stays
 * `processing: true` for good: Payload's runner only picks jobs with `processing: false`, and the
 * review view would count it as pending, so its document and locales were never queued again.
 * Payload 3.x has no timeout for running jobs, so the translator cancels them with Payload's own
 * `payload.jobs.cancel` and records the reason on the translation status of each locale the job had
 * not finished. a cancelled job is not pending, so the next bulk run or publish queues them again.
 *
 * returns the ids of the jobs it cancelled.
 */
export const cancelStaleTranslateJobs = async (
  req: PayloadRequest,
  { olderThanMinutes = readStaleJobMinutes(req) }: { olderThanMinutes?: number } = {}
): Promise<(number | string)[]> => {
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000).toISOString()

  const staleWhere: Where = {
    and: [
      { workflowSlug: { equals: TRANSLATE_WORKFLOW_SLUG } },
      { processing: { equals: true } },
      { completedAt: { exists: false } },
      { hasError: { not_equals: true } },
      { updatedAt: { less_than: cutoff } }
    ]
  }

  const { docs: stale } = await req.payload.find({
    collection: JOBS_SLUG as never,
    where: staleWhere,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req
  })
  if (!stale.length) return []

  const ids = (stale as unknown as JobRow[]).map(({ id }) => id)

  // the same conditions again: a job that finished or moved on since the find is left alone
  await req.payload.jobs.cancel({
    where: { and: [{ id: { in: ids } }, ...(staleWhere.and ?? [])] },
    overrideAccess: true,
    req
  })

  const { docs: after } = await req.payload.find({
    collection: JOBS_SLUG as never,
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req
  })
  const cancelled = (after as unknown as JobRow[]).filter((job) => job.hasError && job.error?.cancelled)

  const failure = `stopped: the job made no progress for over ${olderThanMinutes} minutes (its run was likely killed, e.g. by a function timeout) and was cancelled; translate the locale again`

  for (const job of cancelled) {
    const input = job.input ?? {}
    const entity = input.collection ? `${input.collection}#${input.id}` : input.global
    const finished = finishedLocales(job)
    const locales = (input.toLocales ?? (input.toLocale ? [input.toLocale] : [])).filter((locale) => !finished.has(locale))

    req.payload.logger.warn({ msg: `[translate] cancelled stale translate job ${job.id} (${entity} → ${locales.join(', ')}): no progress for over ${olderThanMinutes} minutes` })

    for (const locale of locales)
      await recordTranslationFailure({ req, collectionSlug: input.collection, globalSlug: input.global, id: input.id, locale, failure })
  }

  return cancelled.map(({ id }) => id)
}
