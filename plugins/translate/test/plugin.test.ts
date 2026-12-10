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

const { loadJobsProgress } = await import('../src/review/bulk')

const hostConfig = (jobs?: Config['jobs']): Config => ({
  collections: [{ slug: 'pages', fields: [{ name: 'title', type: 'text', localized: true }] }],
  globals: [{ slug: 'header', fields: [{ name: 'label', type: 'text', localized: true }] }],
  localization: { defaultLocale: 'en', locales: ['en', 'sk', 'cs'] },
  ...(jobs ? { jobs } : {})
}) as Config

const build = (options: { autoTranslate?: boolean; review?: boolean }, jobs?: Config['jobs']) =>
  translator({ collections: ['pages'] as never, globals: ['header'] as never, resolvers: [{ key: 'copy', resolve: async () => ({ success: false }) }], ...options })(hostConfig(jobs)) as Config

// what payload passes to jobsCollectionOverrides: its default jobs collection, hidden in the System group
const defaultJobsCollection = (): CollectionConfig => ({ slug: 'payload-jobs', admin: { group: 'System', hidden: true }, fields: [] })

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

describe('the host jobs config', () => {
  it('keeps the host jobsCollectionOverrides, applied to the shown jobs collection', () => {
    const config = build({ autoTranslate: false }, {
      jobsCollectionOverrides: ({ defaultJobsCollection }) => ({
        ...defaultJobsCollection,
        access: { read: () => false },
        admin: { ...defaultJobsCollection.admin, group: 'Ops' }
      })
    })

    const collection = config.jobs?.jobsCollectionOverrides?.({ defaultJobsCollection: defaultJobsCollection() })

    expect(collection?.admin).toEqual({ group: 'Ops', hidden: false })
    expect(collection?.access?.read).toBeFunction()
  })

  it('keeps the jobs collection hidden when the host override hides it', () => {
    const config = build({ autoTranslate: false }, {
      jobsCollectionOverrides: ({ defaultJobsCollection }) => ({ ...defaultJobsCollection, admin: { ...defaultJobsCollection.admin, hidden: true } })
    })

    const collection = config.jobs?.jobsCollectionOverrides?.({ defaultJobsCollection: defaultJobsCollection() })

    expect(collection?.admin?.hidden).toBe(true)
  })

  it('shows the jobs collection when the host has no override', () => {
    const config = build({ autoTranslate: false })

    expect(config.jobs?.jobsCollectionOverrides?.({ defaultJobsCollection: defaultJobsCollection() }).admin).toEqual({ group: 'System', hidden: false })
  })

  it('throws instead of flipping a host deleteJobOnComplete: true', () => {
    expect(() => build({ autoTranslate: false }, { deleteJobOnComplete: true })).toThrow('`jobs.deleteJobOnComplete: true` conflicts with the translate jobs')
    expect(build({ autoTranslate: true }, { deleteJobOnComplete: false }).jobs?.deleteJobOnComplete).toBe(false)
  })

  it('leaves a host deleteJobOnComplete: true alone when the translator registers no jobs', () => {
    expect(build({ autoTranslate: false, review: false }, { deleteJobOnComplete: true }).jobs?.deleteJobOnComplete).toBe(true)
  })
})

describe('loadJobsProgress', () => {
  const progressRequest = (config: Config, collections: Record<string, unknown>) => ({
    // no job is stale: the find for stale jobs comes back empty
    payload: { config, collections, count: async () => ({ totalDocs: 2 }), find: async () => ({ docs: [] }) }
  }) as never

  it('counts the translate jobs when they are registered', async () => {
    expect(await loadJobsProgress(progressRequest(build({ autoTranslate: false }), { 'payload-jobs': {} }))).toEqual({ pending: 2, running: 2, failed: 2 })
  })

  it('fails closed when the jobs are missing', async () => {
    const run = loadJobsProgress(progressRequest(build({ autoTranslate: false }), {}))

    await expect(run).rejects.toThrow('The translate workflow or the payload-jobs collection is missing from the Payload config')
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

describe('the wrapped jobs run endpoint', () => {
  const runEndpointOf = (config: Config, hostRun: Endpoint['handler']) => {
    const collection = config.jobs!.jobsCollectionOverrides!({
      defaultJobsCollection: { ...defaultJobsCollection(), endpoints: [{ path: '/run', method: 'get', handler: hostRun }] }
    })
    return (collection.endpoints as Endpoint[]).find(({ path }) => path === '/run')!
  }

  const requestFor = (config: Config, find: () => Promise<unknown>) => {
    const errors: string[] = []
    const req = {
      payload: {
        config,
        logger: { error: ({ msg }: { msg: string }) => errors.push(msg), warn: () => {} },
        find
      }
    }
    return { req, errors }
  }

  it('still runs the queue when cancelling stale jobs fails, and logs why', async () => {
    let ran = 0
    const config = build({ autoTranslate: false }, { access: { run: () => true } })
    const endpoint = runEndpointOf(config, async () => { ran++; return Response.json({ message: 'ok' }) })
    const { req, errors } = requestFor(config, async () => { throw new Error('database unreachable') })

    const response = await endpoint.handler(req as never)

    expect(ran).toBe(1)
    expect(response.status).toBe(200)
    expect(errors).toEqual(['[translate] could not cancel stale translate jobs; running the queue anyway'])
  })

  it('asks the host\'s access function once per request, sharing its answer with Payload\'s handler', async () => {
    let asked = 0
    let cancelled = 0
    const config = build({ autoTranslate: false }, { access: { run: () => { asked++; return true } } })
    const endpoint = runEndpointOf(config, async (req) => {
      // what Payload's handler does first
      await req.payload.config.jobs.access.run({ req })
      return Response.json({ message: 'ok' })
    })
    const { req } = requestFor(config, async () => { cancelled++; return { docs: [] } })

    await endpoint.handler(req as never)

    expect(asked).toBe(1)
    expect(cancelled).toBe(1)
  })

  it('cancels nothing for a caller the host does not allow to run jobs', async () => {
    let cancelled = 0
    const config = build({ autoTranslate: false }, { access: { run: () => false } })
    const endpoint = runEndpointOf(config, async () => Response.json({ message: 'Unauthorized' }, { status: 401 }))
    const { req } = requestFor(config, async () => { cancelled++; return { docs: [] } })

    expect((await endpoint.handler(req as never)).status).toBe(401)
    expect(cancelled).toBe(0)
  })

  it('fails at startup when a later override dropped the wrapper', async () => {
    const config = build({ autoTranslate: false }, {
      jobsCollectionOverrides: ({ defaultJobsCollection: collection }) => ({ ...collection, endpoints: [{ path: '/run', method: 'get', handler: async () => Response.json({}) }] })
    })
    const jobs = config.jobs!.jobsCollectionOverrides!({ defaultJobsCollection: { ...defaultJobsCollection(), endpoints: [] } })
    const payload = { collections: { 'payload-jobs': { config: jobs } } }

    await expect((config.onInit as (payload: unknown) => Promise<void>)(payload)).rejects.toThrow('no longer cancels stale translate jobs first')
  })
})
