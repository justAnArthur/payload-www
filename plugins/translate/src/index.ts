import type {
  CollectionAfterChangeHook,
  CollectionConfig,
  CollectionSlug,
  Config,
  GlobalAfterChangeHook,
  GlobalConfig,
  GlobalSlug,
  Payload,
  PayloadRequest,
  Plugin,
  TaskConfig,
  WorkflowConfig
} from 'payload'
import { deepMerge } from 'payload/shared'

import { CustomButton } from './client/components/CustomButton'
import { translations } from './i18n-translations'
import { createAutoTranslateCollectionHook } from './jobs/createAutoTranslateCollectionHook'
import { createAutoTranslateGlobalHook } from './jobs/createAutoTranslateGlobalHook'
import { createTranslateTask } from './jobs/createTranslateTask'
import { cancelStaleTranslateJobs } from './jobs/cancelStaleTranslateJobs'
import { createTranslateWorkflow } from './jobs/createTranslateWorkflow'
import { createTranslationStatusCollection } from './review/collection'
import { REVIEW_VIEW_PATH } from './review/constants'
import { reviewEndpoints } from './review/endpoints'
import { translateEndpoint } from './translate/endpoint'
import { translateOperation } from './translate/operation'
import type { TranslatorConfig } from './types'

export { copyResolver } from './resolvers/copy'

export { googleResolver } from './resolvers/google'

export { libreResolver } from './resolvers/libreTranslate'

export { openAIResolver } from './resolvers/openAI'
export * from './resolvers/types'

export { translateOperation }



export const AUTO_TRANSLATE_MARKER = Symbol.for(
  '@justanarthur/payload-plugin-translator/auto-translate'
)

type MarkedHook = { [AUTO_TRANSLATE_MARKER]?: true }

export const translator: (pluginConfig: TranslatorConfig) => Plugin = (pluginConfig) => {
  return (config) => {
    if (pluginConfig.disabled || !config.localization || config.localization.locales.length < 2)
      return config

    validateOptions(pluginConfig)

    const autoTranslate = pluginConfig.autoTranslate ?? true
    const review = pluginConfig.review ?? true
    // the afterChange hook queues the jobs, and the review view's bulk action and job progress read them
    const registerJobs = autoTranslate || review

    const updatedConfig: Config = {
      ...config,
      admin: {
        ...(config.admin ?? {}),
        ...(review
          ? {
              components: {
                ...(config.admin?.components ?? {}),
                afterNavLinks: [
                  ...(config.admin?.components?.afterNavLinks ?? []),
                  '@justanarthur/payload-plugin-translator/client#TranslationsNavLink'
                ],
                views: {
                  ...(config.admin?.components?.views ?? {}),
                  translations: {
                    Component: '@justanarthur/payload-plugin-translator/rsc#TranslationsView',
                    path: REVIEW_VIEW_PATH
                  }
                }
              }
            }
          : {}),
        custom: {
          ...(config.admin?.custom ?? {}),
          translator: {
            resolvers: pluginConfig.resolvers.map(({ key }) => ({ key }))
          }
        }
      },
      collections: [
        ...(config.collections?.map((collection) => {
          if (!pluginConfig.collections.includes(collection.slug as CollectionSlug))
            return collection

          return {
            ...collection,
            admin: {
              ...(collection.admin ?? {}),
              components: {
                ...(collection.admin?.components ?? {}),
                edit: {
                  ...(collection.admin?.components?.edit ?? {}),
                  PublishButton: CustomButton('publish'),
                  SaveButton: CustomButton('save')
                }
              }
            },
            ...(autoTranslate
              ? {
                  hooks: attachCollectionHook(
                    collection.hooks,
                    createAutoTranslateCollectionHook({ collectionSlug: String(collection.slug) }).afterChange
                  )
                }
              : {})
          }
        }) ?? []),
        ...(review ? [createTranslationStatusCollection()] : [])
      ],
      custom: {
        ...(config.custom ?? {}),
        translator: {
          ...pluginConfig
        }
      },
      endpoints: [
        ...(config.endpoints ?? []),
        {
          handler: translateEndpoint,
          method: 'post',
          path: '/translator/translate'
        },
        ...(review ? reviewEndpoints : [])
      ],
      globals:
        config.globals?.map((global) => {
          if (!pluginConfig.globals.includes(global.slug as GlobalSlug)) return global

          return {
            ...global,
            admin: {
              ...(global.admin ?? {}),
              components: {
                ...(global.admin?.components ?? {}),
                elements: {
                  ...(global.admin?.components?.elements ?? {}),
                  PublishButton: CustomButton('publish'),
                  SaveButton: CustomButton('save')
                }
              }
            },
            ...(autoTranslate
              ? {
                  hooks: attachGlobalHook(
                    global.hooks,
                    createAutoTranslateGlobalHook({ globalSlug: String(global.slug) })
                  )
                }
              : {})
          }
        }) ?? [],
      onInit: async (payload) => {
        assertSlugNamespaces(payload, pluginConfig.slugNamespaces)
        if (registerJobs) assertRunRecoversStaleJobs(payload)
        await config.onInit?.(payload)
      },
      i18n: {
        ...config.i18n,
        translations: {
          ...deepMerge(config.i18n?.translations ?? {}, translations)
        }
      },
      ...(registerJobs
        ? {
            jobs: {
              ...(config.jobs ?? {}),
              ...(config.jobs?.access?.run
                ? { access: { ...config.jobs.access, run: oncePerRequest(config.jobs.access.run) } }
                : {}),
              tasks: ensureJobBySlug<TaskConfig>(config.jobs?.tasks, createTranslateTask()),
              workflows: ensureJobBySlug<WorkflowConfig<any>>(
                config.jobs?.workflows,
                createTranslateWorkflow()
               ),
              // the review view reads finished jobs to show each document's last translation run
              deleteJobOnComplete: keepFinishedJobs(config.jobs?.deleteJobOnComplete),
              jobsCollectionOverrides: showJobsCollection(config.jobs?.jobsCollectionOverrides)
            }
          }
        : {})
    }

    return updatedConfig
  }
}



type JobsConfig = NonNullable<Config['jobs']>

function validateOptions({ staleJobMinutes, slugNamespaces }: TranslatorConfig) {
  if (staleJobMinutes !== undefined && !(Number.isFinite(staleJobMinutes) && staleJobMinutes > 0))
    throw new Error(`translator: \`staleJobMinutes\` must be a positive number of minutes, got ${String(staleJobMinutes)}.`)

  const seen = new Set<string>()
  for (const namespace of slugNamespaces ?? []) {
    if (!Array.isArray(namespace) || namespace.length < 2)
      throw new Error(`translator: each \`slugNamespaces\` entry lists two or more collections that share urls, got ${JSON.stringify(namespace)}.`)
    for (const slug of namespace) {
      if (seen.has(slug))
        throw new Error(`translator: collection \`${slug}\` is in more than one \`slugNamespaces\` entry; merge them into one.`)
      seen.add(slug)
    }
  }
}

/** a namespace collection the clash check can't query would make every translation of its group fail */
function assertSlugNamespaces(payload: Payload, slugNamespaces: TranslatorConfig['slugNamespaces']) {
  for (const slug of (slugNamespaces ?? []).flat()) {
    const collection = payload.collections[slug]
    if (!collection)
      throw new Error(`translator: \`slugNamespaces\` names collection \`${slug}\`, which is not in the Payload config.`)
    if (!collection.config.flattenedFields.some((field) => field.name === 'slug'))
      throw new Error(`translator: \`slugNamespaces\` names collection \`${slug}\`, which has no top-level \`slug\` field.`)
  }
}

function keepFinishedJobs(deleteJobOnComplete: JobsConfig['deleteJobOnComplete']): false {
  if (deleteJobOnComplete === true)
    throw new Error(
      'translator: `jobs.deleteJobOnComplete: true` conflicts with the translate jobs, which keep finished jobs so the review view can show the last translation run of each document. Remove the option, or set both `autoTranslate: false` and `review: false` if the translator should register no jobs.'
    )
  return false
}

/**
 * shows the jobs collection (Payload hides it by default) so editors can see failed translations,
 * then hands it to the host's own override, which has the last word, `admin.hidden` included
 */
function showJobsCollection(hostOverrides: JobsConfig['jobsCollectionOverrides']): NonNullable<JobsConfig['jobsCollectionOverrides']> {
  return ({ defaultJobsCollection }) => {
    const shown = {
      ...defaultJobsCollection,
      admin: { ...defaultJobsCollection.admin, hidden: false },
      endpoints: recoverStaleJobsOnRun(defaultJobsCollection.endpoints)
    }
    return hostOverrides ? hostOverrides({ defaultJobsCollection: shown }) : shown
  }
}

const RECOVERS_STALE_JOBS = Symbol.for('@justanarthur/payload-plugin-translator/recovers-stale-jobs')

type RunAccess = NonNullable<NonNullable<JobsConfig['access']>['run']>

/**
 * the run endpoint below asks `jobs.access.run` before Payload's own handler asks it again for
 * the same request; a host's access function runs once per request and both get its answer.
 * Payload's default (a signed-in user) is cheap and left as it is
 */
function oncePerRequest(run: RunAccess): RunAccess {
  const answers = new WeakMap<object, ReturnType<RunAccess>>()
  return (args) => {
    if (!answers.has(args.req)) answers.set(args.req, run(args))
    return answers.get(args.req) as ReturnType<RunAccess>
  }
}

/**
 * Payload has no hook before jobs run, so the translator wraps the jobs collection's own run
 * endpoint (`GET /api/payload-jobs/run`, what a Vercel cron calls): a caller allowed to run jobs
 * first cancels the translate jobs a killed run left processing, then Payload runs the queue as
 * before. without it only an editor's bulk action would ever free them. a failing cleanup is
 * logged and the queue still runs: it must not stop every other job
 */
function recoverStaleJobsOnRun(endpoints: CollectionConfig['endpoints']): CollectionConfig['endpoints'] {
  if (!Array.isArray(endpoints)) return endpoints

  return endpoints.map((endpoint) => {
    if (endpoint.path !== '/run' || endpoint.method !== 'get') return endpoint

    const run = endpoint.handler
    const handler = Object.assign(async (req: PayloadRequest) => {
      const access = req.payload.config.jobs?.access?.run
      if (access && await access({ req })) {
        try {
          await cancelStaleTranslateJobs(req)
        } catch (error) {
          req.payload.logger.error({ err: error, msg: '[translate] could not cancel stale translate jobs; running the queue anyway' })
        }
      }
      return run(req)
    }, { [RECOVERS_STALE_JOBS]: true })

    return { ...endpoint, handler }
  })
}

/** a later config step (e.g. the host's `jobsCollectionOverrides`) may have replaced the run endpoint */
function assertRunRecoversStaleJobs(payload: Payload) {
  const endpoints = payload.collections['payload-jobs' as CollectionSlug]?.config.endpoints
  const run = Array.isArray(endpoints)
    ? endpoints.find((endpoint) => endpoint.path === '/run' && endpoint.method === 'get')
    : undefined

  if (!run || !(run.handler as { [RECOVERS_STALE_JOBS]?: true })[RECOVERS_STALE_JOBS])
    throw new Error(
      'translator: the payload-jobs `GET /run` endpoint no longer cancels stale translate jobs first; something after the translator (e.g. a `jobsCollectionOverrides` that replaces `endpoints`) removed its wrapper. Keep the endpoints from `defaultJobsCollection.endpoints` in that override.'
    )
}

function ensureJobBySlug<T extends { slug: string }>(existing: T[] | undefined, job: T): T[] {
  const list = existing ?? []
  if (list.some((entry) => entry.slug === job.slug)) return list
  return [...list, job]
}








function attachCollectionHook(
  existing: CollectionConfig['hooks'] | undefined,
  hookToAttach: CollectionAfterChangeHook
): NonNullable<CollectionConfig['hooks']> {
  const list = toHookArray(existing?.afterChange)
  if (list.some(isMarkedAutoTranslate)) return existing ?? {}
  return {
    ...(existing ?? {}),
    afterChange: [markAutoTranslate(hookToAttach), ...list]
  }
}

function attachGlobalHook(
  existing: GlobalConfig['hooks'] | undefined,
  hookToAttach: GlobalAfterChangeHook
): NonNullable<GlobalConfig['hooks']> {
  const list = toHookArray(existing?.afterChange)
  if (list.some(isMarkedAutoTranslate)) return existing ?? {}
  return {
    ...(existing ?? {}),
    afterChange: [markAutoTranslate(hookToAttach), ...list]
  }
}

function toHookArray<T>(input: T | T[] | undefined): T[] {
  if (input === undefined) return []
  return Array.isArray(input) ? input : [input]
}

function markAutoTranslate<T extends object>(hook: T): T & MarkedHook {
  ;(hook as MarkedHook)[AUTO_TRANSLATE_MARKER] = true
  return hook as T & MarkedHook
}

function isMarkedAutoTranslate(hook: unknown): boolean {
  return Boolean((hook as MarkedHook | undefined)?.[AUTO_TRANSLATE_MARKER])
}
