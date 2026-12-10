import type { TaskConfig, TaskHandler } from 'payload'

import { findEntityWithConfig } from '../translate/findEntityWithConfig'
import { translateOperation } from '../translate/operation'
import { persistTranslation } from '../translate/persistTranslation'
import { NO_RESOLVER_MESSAGE } from '../utils/noResolver'
import { isTranslateMode, type TranslateMode, translateModeArgs } from '../utils/translateMode'
import { assertJobNotCancelled, startJobHeartbeat } from './jobLiveness'







export type TranslateTaskConfig = Omit<TaskConfig, 'handler'> & {
  handler: TaskHandler<string, string>
}

export type CreateTranslateTaskOptions = {
  
  resolverKey?: string
  
  slug?: string
}


export function createTranslateTask(options: CreateTranslateTaskOptions = {}): TranslateTaskConfig {
  const { slug = 'translateEntityToLocale' } = options

  return {
    slug,
    inputSchema: [
      { name: 'id', type: 'number', required: false },
      { name: 'collection', type: 'text', required: false },
      { name: 'global', type: 'text', required: false },
      { name: 'fromLocale', type: 'text', required: true },
      { name: 'toLocale', type: 'text', required: true },
      { name: 'resolver', type: 'text', required: false },
      { name: 'mode', type: 'text', required: false }
    ],
    // `failure` is set when the locale was not saved, e.g. `slug clash: …`
    outputSchema: [{ name: 'failure', type: 'text', required: false }],
    retries: 3,
    handler: async (args) => {
      const { job, req } = args as unknown as { job: { id: string }; req: import('payload').PayloadRequest }
      const stopHeartbeat = startJobHeartbeat(req, job.id)
      try {
        return await runTranslateTask(args)
      } finally {
        stopHeartbeat()
      }
    }
  }

  async function runTranslateTask(args: Parameters<TranslateTaskConfig['handler']>[0]) {
      const { input, job, req } = args as unknown as {
        input: {
          id?: number | string
          collection?: string
          global?: string
          fromLocale: string
          toLocale: string
          resolver?: string
          mode?: TranslateMode
        }
        job: { id: string }
        req: import('payload').PayloadRequest
      }
      const { id, collection, global, fromLocale, toLocale, resolver: inputResolver } = input
      const mode = isTranslateMode(input.mode) ? input.mode : readAutoTranslateMode(req)

      if (!collection && !global) {
        throw new Error('translateTask: either `collection` or `global` must be provided')
      }

      const resolverKey = options.resolverKey ?? inputResolver ?? readFirstResolverKey(req)
      if (!resolverKey) {
        throw new Error(
          `translateTask: ${NO_RESOLVER_MESSAGE} (Or pass \`resolverKey\` to \`createTranslateTask\`, or queue the workflow with a \`resolver\` input.)`
        )
      }

      const entityLabel = collection || global

      req.payload.logger.info({
        jobId: job.id,
        msg: `translating ${entityLabel} to locale ${toLocale}`
      })

      let result: Awaited<ReturnType<typeof translateOperation>>
      try {
        result = await translateOperation({
          req,
          collectionSlug: collection,
          globalSlug: global,
          ...translateModeArgs(mode),
          id,
          locale: toLocale,
          localeFrom: fromLocale,
          overrideAccess: true,
          resolver: resolverKey,
          update: false
        })
      } catch (error) {
        req.payload.logger.error({
          jobId: job.id,
          msg: `translateOperation threw for ${entityLabel} → ${toLocale}: ${String(error)}`
        })
        throw error
      }

      if (!result.success) {
        req.payload.logger.error({
          jobId: job.id,
          msg: `translation for ${entityLabel} to ${toLocale} failed (resolver returned success=false)`
        })
        throw new Error(`translateTask: resolver returned success=false for ${entityLabel} → ${toLocale}`)
      }

      // an edit that landed while the resolver ran queued its own job; this snapshot is stale
      const latest = await findEntityWithConfig({
        collectionSlug: collection,
        globalSlug: global,
        id,
        locale: fromLocale,
        overrideAccess: true,
        req
      })

      if (String(latest.doc?.updatedAt) !== String(result.dataFrom?.updatedAt)) {
        req.payload.logger.warn({
          jobId: job.id,
          msg: `[translate] ${entityLabel}#${id ?? global} changed during translation — skipping ${toLocale}, the newer save re-queues it`
        })
        return { output: { success: true } }
      }

      // a run that only synced relationships/selects still has to persist —
      // no resolver will ever report those changes as translated values
      if (result.translatedCount === 0 && result.syncedCount === 0) {
        req.payload.logger.info({ jobId: job.id, msg: `[translate] ${entityLabel}#${id ?? global} → ${toLocale}: nothing to translate` })
        return { output: { success: true } }
      }

      const translated = result.translatedData ?? {}
      const { _locale: _dropLocale, _parent_id: _dropParent, updatedAt: _dropUpdatedAt, createdAt: _dropCreatedAt, ...data } = translated

      req.payload.logger.info({
        jobId: job.id,
        msg: `[translate] persisting ${entityLabel}#${id ?? global} → ${toLocale}` +
          (result.translatedCount === 0 ? ' (field sync only)' : '')
      })

      // a job cancelled as stale meanwhile must not write: its replacement may be running already
      await assertJobNotCancelled(req, job.id)

      let persisted: Awaited<ReturnType<typeof persistTranslation>>
      try {
        persisted = await persistTranslation({
          req,
          collectionSlug: collection,
          globalSlug: global,
          id,
          locale: toLocale,
          data,
          config: latest.config,
          dataFrom: latest.doc,
          overrideAccess: true
        })
      } catch (error) {
        req.payload.logger.error({
          jobId: job.id,
          msg: `persist failed for ${entityLabel} (id=${id ?? global}) at locale ${toLocale}: ${String(error)}`
        })
        throw error
      }

      // a slug clash or invalid data fails the same way on every retry: the task completes with
      // the failure as its output, and the workflow fails the job without retrying it
      if (persisted.failure) return { output: { failure: persisted.failure } }

      req.payload.logger.info({
        jobId: job.id,
        msg: `translation complete for ${entityLabel} → ${toLocale}`
      })

      return { output: { success: true } }
  }
}

function readFirstResolverKey(req: unknown): string {
  if (!req || typeof req !== 'object') return ''
  const custom = (req as { payload?: { config?: { custom?: { translator?: { resolvers?: unknown } } } } })
    .payload?.config?.custom?.translator?.resolvers
  if (!Array.isArray(custom) || custom.length === 0) return ''
  const first = custom[0] as { key?: unknown }
  return typeof first?.key === 'string' ? first.key : ''
}

function readAutoTranslateMode(req: import('payload').PayloadRequest): TranslateMode {
  const mode = req.payload.config.custom?.translator?.autoTranslateMode
  return isTranslateMode(mode) ? mode : 'missing'
}
