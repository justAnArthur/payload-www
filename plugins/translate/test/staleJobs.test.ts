import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, createLocalReq, getPayload, type Payload } from 'payload'

import { translator } from '../src/index'
import { cancelStaleTranslateJobs } from '../src/jobs/cancelStaleTranslateJobs'
import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import type { TranslateResolver } from '../src/resolvers/types'
import { loadJobsProgress } from '../src/review/bulk'
import { TRANSLATION_STATUS_SLUG } from '../src/review/constants'
import { upsertTranslationStatus } from '../src/review/recordTranslationStatus'

type JobRow = { hasError?: boolean; processing?: boolean; completedAt?: string | null; error?: { cancelled?: boolean } }

const echo: TranslateResolver = { key: 'echo', resolve: ({ texts }) => ({ success: true, translatedTexts: texts }) }

let payload: Payload
let user: Record<string, unknown>

beforeAll(async () => {
  const config = buildConfig({
    secret: 'stale-jobs-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: { defaultLocale: 'sk', locales: ['sk', 'cs', 'de'] },
    collections: [{
      slug: 'pages',
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'slug', type: 'text', localized: true, unique: true }
      ]
    }],
    plugins: [translator({ collections: ['pages'], globals: [], resolvers: [echo], staleJobMinutes: 10 })],
    telemetry: false,
    logger: { options: { level: 'silent' } }
  })

  // its own key: other test files start their own Payload in the same process
  payload = await getPayload({ config, disableOnInit: false, key: 'stale-jobs' })
  user = await payload.create({ collection: 'users', data: { email: 'editor@example.com', password: 'test-only' } }) as never
})

const editorReq = async () => await createLocalReq({ user: { ...user, collection: 'users' } as never }, payload)

afterAll(async () => {
  await payload?.destroy()
})

/** a job its runner picked up and then lost, last touched `minutesAgo` minutes ago */
const strandJob = async (pageId: number | string, minutesAgo: number, toLocales = ['cs']) => {
  const job = await payload.jobs.queue({
    workflow: TRANSLATE_WORKFLOW_SLUG,
    input: { id: pageId, collection: 'pages', fromLocale: 'sk', toLocales, updatedAt: new Date().toISOString(), resolver: 'echo' }
  })
  const updatedAt = new Date(Date.now() - minutesAgo * 60_000).toISOString()
  await payload.db.updateJobs({ id: job.id, data: { processing: true, updatedAt } as never, req: {} })
  return job
}

const readJob = async (id: number | string) =>
  await payload.findByID({ collection: 'payload-jobs', id, depth: 0 }) as unknown as JobRow

/** what a cron calling `GET /api/payload-jobs/run` reaches: the jobs collection's own run endpoint */
const callRunEndpoint = async () => {
  const endpoint = payload.collections['payload-jobs'].config.endpoints
    ? (payload.collections['payload-jobs'].config.endpoints as { path: string; method: string; handler: (req: unknown) => Promise<Response> }[])
      .find(({ path, method }) => path === '/run' && method === 'get')
    : undefined
  const req = Object.assign(await editorReq(), { query: {} })
  return endpoint!.handler(req)
}

const failureOf = async (pageId: number | string, locale: string) => {
  const { docs } = await payload.find({
    collection: TRANSLATION_STATUS_SLUG as never,
    where: { and: [{ entity: { equals: `pages:${pageId}` } }, { locale: { equals: locale } }] }
  })
  return (docs[0] as { failure?: string } | undefined)?.failure ?? null
}

describe('stale translate jobs', () => {
  // each test starts with an empty queue
  beforeEach(async () => {
    await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
  })

  it('are cancelled by Payload\'s run endpoint, which a cron calls, before it runs the queue', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: { title: 'O nás', slug: 'o-nas' }, context: { disableAutoTranslate: true } })
    const job = await strandJob(page.id, 30)

    // Payload's runner never picks a processing job, so on its own it stays stuck
    await payload.jobs.run()
    expect((await readJob(job.id)).processing).toBe(true)

    // a replacement queued by a publish; the run endpoint frees the stuck job, then runs this one
    await payload.jobs.queue({
      workflow: TRANSLATE_WORKFLOW_SLUG,
      input: { id: page.id, collection: 'pages', fromLocale: 'sk', toLocales: ['cs'], updatedAt: new Date().toISOString(), resolver: 'echo' }
    })
    expect((await callRunEndpoint()).status).toBe(200)

    expect(await readJob(job.id)).toMatchObject({ processing: false, hasError: true, error: { cancelled: true } })
    expect((await payload.findByID({ collection: 'pages', id: page.id, locale: 'cs', fallbackLocale: false })).title).toBe('O nás')
  })

  it('record why on the locales the job had not finished, and only on those', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: { title: 'Tím', slug: 'tim' }, context: { disableAutoTranslate: true } })
    const job = await strandJob(page.id, 30, ['cs', 'de'])
    // cs finished before the run was killed; its task is in the log
    await payload.db.updateJobs({
      id: job.id,
      req: {},
      data: {
        updatedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
        log: [{
          id: 'log-cs', executedAt: new Date().toISOString(), completedAt: new Date().toISOString(), taskSlug: 'translateEntityToLocale',
          taskID: `pages-${page.id}-sk-cs-x`, input: { toLocale: 'cs' }, output: { success: true }, state: 'succeeded'
        }]
      } as never
    })

    expect(await cancelStaleTranslateJobs(await editorReq())).toEqual([job.id])

    expect(await failureOf(page.id, 'cs')).toBeNull()
    expect(await failureOf(page.id, 'de')).toStartWith('stopped: the job made no progress for over 10 minutes')
  })

  it('are left alone within the threshold, and the review view\'s counts only read', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: { title: 'Kontakt', slug: 'kontakt' }, context: { disableAutoTranslate: true } })
    const fresh = await strandJob(page.id, 5)
    const stale = await strandJob(page.id, 30)
    const req = await editorReq()

    // the view loads these on every GET: it must not write, so the stale job stays as it is
    expect(await loadJobsProgress(req)).toMatchObject({ pending: 2, running: 2 })
    expect(await readJob(stale.id)).toMatchObject({ processing: true, hasError: false })

    expect(await cancelStaleTranslateJobs(req)).toEqual([stale.id])
    expect(await readJob(fresh.id)).toMatchObject({ processing: true, hasError: false })

    expect(await cancelStaleTranslateJobs(req, { olderThanMinutes: 1 })).toEqual([fresh.id])
  })

  it('never touches a finished job', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: { title: 'Cenník', slug: 'cennik' }, context: { disableAutoTranslate: true } })
    const job = await strandJob(page.id, 30)
    const completedAt = new Date().toISOString()
    await payload.db.updateJobs({ id: job.id, data: { processing: false, completedAt } as never, req: {} })
    await payload.db.updateJobs({ id: job.id, data: { processing: true, updatedAt: new Date(Date.now() - 60 * 60_000).toISOString() } as never, req: {} })

    expect(await cancelStaleTranslateJobs(await editorReq())).toEqual([])
    expect((await readJob(job.id)).hasError).toBe(false)
  })

  it('rejects a threshold that is not a positive number', () => {
    for (const staleJobMinutes of [0, -1, Number.NaN])
      expect(() => translator({ collections: [], globals: [], resolvers: [echo], staleJobMinutes })({
        localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] }
      } as never)).toThrow('`staleJobMinutes` must be a positive number')
  })
})

describe('translation status rows', () => {
  it('stay one per entity and locale when two writers record at once', async () => {
    const req = await editorReq()
    await Promise.all([
      upsertTranslationStatus(req, 'pages:race', 'cs', { failure: 'first' }),
      upsertTranslationStatus(req, 'pages:race', 'cs', { failure: 'second' }),
      upsertTranslationStatus(req, 'pages:race', 'cs', { failure: 'third' })
    ])

    const { docs } = await payload.find({ collection: TRANSLATION_STATUS_SLUG as never, where: { entity: { equals: 'pages:race' } } })
    expect(docs).toHaveLength(1)
  })
})
