import { describe, expect, it, mock } from 'bun:test'
import type { CollectionConfig, Config, Endpoint, GlobalConfig } from 'payload'

const review = (coverage: Record<string, number>) =>
  Object.fromEntries(Object.entries(coverage).map(([locale, value]) => [locale, { summary: { coverage: value, slugMissing: false }, stale: false, reviewed: false }]))

// keep the real exports other test files use; only the review loaders are stubbed
const loadReview = { ...(await import('../src/review/loadReview')) }

mock.module('../src/review/loadReview', () => ({
  ...loadReview,
  readLocales: () => ({ defaultLocale: 'en', targetLocales: ['sk', 'cs'] }),
  loadGlobalsReview: async () => ({ entities: [] }),
  loadCollectionReview: async () => ({
    totalPages: 1,
    entities: [
      { key: 'pages:1', id: 1, collectionSlug: 'pages', locales: review({ sk: 100, cs: 100 }) },
      { key: 'pages:2', id: 2, collectionSlug: 'pages', locales: review({ sk: 40, cs: 100 }) }
    ]
  })
}))

const { AUTO_TRANSLATE_MARKER, translator } = await import('../src/index')
const { TRANSLATE_TASK_SLUG, TRANSLATE_WORKFLOW_SLUG } = await import('../src/jobs/constants')

const hostConfig = (): Config => ({
  collections: [{ slug: 'pages', fields: [{ name: 'title', type: 'text', localized: true }] }],
  globals: [{ slug: 'header', fields: [{ name: 'label', type: 'text', localized: true }] }],
  localization: { defaultLocale: 'en', locales: ['en', 'sk', 'cs'] }
}) as Config

const build = (options: { autoTranslate?: boolean; review?: boolean }) =>
  translator({ collections: ['pages'] as never, globals: ['header'] as never, resolvers: [{ key: 'copy', resolve: async () => ({ success: false }) }], ...options })(hostConfig()) as Config

const hasAutoTranslateHook = (entity: CollectionConfig | GlobalConfig | undefined) =>
  [entity?.hooks?.afterChange ?? []].flat().some((hook) => Boolean((hook as { [AUTO_TRANSLATE_MARKER]?: true })[AUTO_TRANSLATE_MARKER]))

const registeredJobs = (config: Config) => ({
  tasks: config.jobs?.tasks?.map(({ slug }) => slug) ?? [],
  workflows: config.jobs?.workflows?.map(({ slug }) => slug) ?? []
})

describe('translator plugin config', () => {
  it('registers the translate jobs for the review view with autoTranslate off, without the afterChange hook', () => {
    const config = build({ autoTranslate: false })

    expect(registeredJobs(config)).toEqual({ tasks: [TRANSLATE_TASK_SLUG], workflows: [TRANSLATE_WORKFLOW_SLUG] })
    expect(config.jobs?.deleteJobOnComplete).toBe(false)
    expect(hasAutoTranslateHook(config.collections?.find(({ slug }) => slug === 'pages'))).toBe(false)
    expect(hasAutoTranslateHook(config.globals?.find(({ slug }) => slug === 'header'))).toBe(false)
  })

  it('attaches the afterChange hook and registers the jobs with autoTranslate on', () => {
    const config = build({ autoTranslate: true, review: false })

    expect(registeredJobs(config)).toEqual({ tasks: [TRANSLATE_TASK_SLUG], workflows: [TRANSLATE_WORKFLOW_SLUG] })
    expect(hasAutoTranslateHook(config.collections?.find(({ slug }) => slug === 'pages'))).toBe(true)
    expect(hasAutoTranslateHook(config.globals?.find(({ slug }) => slug === 'header'))).toBe(true)
  })

  it('registers no jobs when neither autoTranslate nor review needs them', () => {
    const config = build({ autoTranslate: false, review: false })

    expect(config.jobs).toBeUndefined()
    expect(hasAutoTranslateHook(config.collections?.find(({ slug }) => slug === 'pages'))).toBe(false)
  })
})

describe('bulk translation with autoTranslate off', () => {
  const bulkEndpoint = (config: Config) =>
    config.endpoints?.find(({ path }) => path === '/translator/review/bulk') as Endpoint

  const bulkRequest = (config: Config, queued: unknown[], collections: Record<string, unknown>) => ({
    user: { id: 1 },
    json: async () => ({ tab: 'pages', mode: 'untranslated' }),
    payload: {
      config,
      collections,
      find: async () => ({ docs: [] }),
      jobs: { queue: async (args: { workflow: string; input: unknown }) => { queued.push(args) } }
    }
  }) as never

  it('queues translate workflows through the jobs the plugin registered', async () => {
    const config = build({ autoTranslate: false })
    const queued: { workflow: string; input: { id: number; toLocales: string[] } }[] = []

    // payload adds the payload-jobs collection while sanitizing a config that has jobs
    const response = await bulkEndpoint(config).handler(bulkRequest(config, queued, { 'payload-jobs': {} }))

    expect(await response.json()).toEqual({ success: true, queuedDocuments: 1, queuedLocales: 1, skippedPending: 0 })
    expect(queued.map(({ workflow, input }) => [workflow, input.id, input.toLocales])).toEqual([[TRANSLATE_WORKFLOW_SLUG, 2, ['sk']]])
  })

  it('fails naming the missing jobs only when something removed them from the config', async () => {
    const config = { ...build({ autoTranslate: false }), jobs: undefined }

    const run = Promise.resolve().then(() => bulkEndpoint(config).handler(bulkRequest(config, [], {})))

    await expect(run).rejects.toThrow('The translate workflow or the payload-jobs collection is missing from the Payload config')
  })
})
