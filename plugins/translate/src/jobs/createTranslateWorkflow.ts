import type { WorkflowConfig, WorkflowHandler } from 'payload'
import { JobCancelledError } from 'payload'

import { recordTranslationFailure } from '../review/recordTranslationStatus'
import { assertJobNotCancelled } from './jobLiveness'



export type TranslateWorkflowConfig = Omit<WorkflowConfig, 'handler'> & {
  handler: WorkflowHandler
}

export type CreateTranslateWorkflowOptions = {

  slug?: string

  taskSlug?: string
}


export function createTranslateWorkflow(
  options: CreateTranslateWorkflowOptions = {}
): TranslateWorkflowConfig {
  const { slug = 'translateEntityToLocales', taskSlug = 'translateEntityToLocale' } = options

  return {
    slug,
    inputSchema: [
      { name: 'id', type: 'number', required: false },
      { name: 'updatedAt', type: 'date', required: true },
      { name: 'collection', type: 'text', required: false },
      { name: 'global', type: 'text', required: false },
      { name: 'fromLocale', type: 'text', required: true },
      // Array of target locales handled by this single per-document workflow.
      { name: 'toLocales', type: 'json', required: false },
      // Kept for backward-compatibility with jobs queued by older versions.
      { name: 'toLocale', type: 'text', required: false },
      { name: 'resolver', type: 'text', required: false },
      { name: 'mode', type: 'text', required: false }
    ],
    handler: async (args) => {
      const { job, req, tasks } = args as unknown as {
        job: {
          id: string
          input: {
            id?: number | string
            updatedAt: string | Date
            collection?: string
            global?: string
            fromLocale: string
            toLocales?: string[]
            toLocale?: string
            resolver?: string
            mode?: string
          }
        }
        req: import('payload').PayloadRequest
        tasks: Record<string, (taskSlug: string, opts: { input: unknown }) => Promise<unknown>>
      }
      const { id, collection, global, fromLocale, toLocales, toLocale, updatedAt, resolver, mode } = job.input

      if (!collection && !global) {
        throw new Error('translateWorkflow: either `collection` or `global` must be provided')
      }

      // Payload marks every job of a batch processing up front; one cancelled as stale while it
      // waited must not start
      await assertJobNotCancelled(req, job.id)

      if (typeof req.payload.config.localization !== 'object') {
        req.payload.logger.error({
          jobId: job.id,
          msg: 'localization is not enabled — skipping auto-translation workflow'
        })
        return
      }

      const entityKey = collection ? `${collection}-${id}` : global
      const updatedAtIso = updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt)

      const requested = Array.isArray(toLocales) && toLocales.length > 0
        ? toLocales
        : toLocale
          ? [toLocale]
          : []
      const targets = requested.filter((locale) => typeof locale === 'string' && locale && locale !== fromLocale)

      if (targets.length === 0) {
        req.payload.logger.warn({
          jobId: job.id,
          msg: `translateWorkflow: no target locales for ${entityKey} — nothing to translate`
        })
        return
      }

      req.payload.logger.info({
        jobId: job.id,
        msg: `scheduling translation of ${entityKey}: ${fromLocale} → [${targets.join(', ')}]`
      })

      // Translate one locale at a time. Each task runs its own `payload.update()`
      // on the SAME document; running them concurrently races on the shared
      // (non-localized) block rows and on the versioned "latest" snapshot, which
      // silently drops whole locales. Awaiting sequentially serializes the writes.
      // A locale that fails doesn't stop the ones after it.
      const retryable: unknown[] = []
      const failures: string[] = []

      for (const target of targets) {
        try {
          const output = await tasks[taskSlug](`${entityKey}-${fromLocale}-${target}-${updatedAtIso}`, {
            input: {
              id,
              collection,
              global,
              fromLocale,
              toLocale: target,
              resolver,
              mode
            }
          }) as { failure?: unknown } | undefined

          if (typeof output?.failure === 'string') failures.push(`${target}: ${output.failure}`)
        } catch (error) {
          if (error instanceof JobCancelledError) throw error
          retryable.push(error)

          // only the first error reaches Payload's job log, so every locale's error is logged
          // here and kept on its translation status, where the review view shows it
          const message = error instanceof Error ? error.message : String(error)
          req.payload.logger.error({ jobId: job.id, msg: `[translate] ${entityKey} → ${target} failed, the job retries it: ${message}` })
          try {
            await recordTranslationFailure({ req, collectionSlug: collection, globalSlug: global, id, locale: target, failure: `error: ${message}` })
          } catch (recordError) {
            req.payload.logger.error({ jobId: job.id, msg: `[translate] could not record the failure of ${entityKey} → ${target}: ${String(recordError)}` })
          }
        }
      }

      // the failed task's error drives Payload's task retries; on a retry the finished
      // locales are restored from the job log, so only the failed ones run again
      if (retryable.length) throw retryable[0]

      // a slug clash or invalid data won't fix itself: the workflow has no retries, so this
      // fails the job once. each locale's failure is also on its translation status
      if (failures.length) {
        throw new Error(`translateWorkflow: ${entityKey} not saved in ${failures.length} locale(s) — ${failures.join('; ')}`)
      }
    }
  }
}
