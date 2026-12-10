import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, createLocalReq, getPayload, type Payload } from 'payload'

import { translator } from '../src/index'
import { cancelStaleTranslateJobs } from '../src/jobs/cancelStaleTranslateJobs'
import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import type { TranslateResolver } from '../src/resolvers/types'
import { loadJobsProgress } from '../src/review/bulk'
import { TRANSLATION_STATUS_SLUG } from '../src/review/constants'

type JobRow = { hasError?: boolean; processing?: boolean; completedAt?: string | null; error?: { cancelled?: boolean } }

const echo: TranslateResolver = { key: 'echo', resolve: ({ texts }) => ({ success: true, translatedTexts: texts }) }

let payload: Payload
let user: Record<string, unknown>

beforeAll(async () => {
  const config = buildConfig({
    secret: 'stale-jobs-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] },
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
const strandJob = async (pageId: number | string, minutesAgo: number) => {
  const job = await payload.jobs.queue({
    workflow: TRANSLATE_WORKFLOW_SLUG,
    input: { id: pageId, collection: 'pages', fromLocale: 'sk', toLocales: ['cs'], updatedAt: new Date().toISOString(), resolver: 'echo' }
  })
  const updatedAt = new Date(Date.now() - minutesAgo * 60_000).toISOString()
  await payload.db.updateJobs({ id: job.id, data: { processing: true, updatedAt } as never, req: {} })
  return job
}

const readJob = async (id: number | string) =>
  await payload.findByID({ collection: 'payload-jobs', id, depth: 0 }) as unknown as JobRow

describe('stale translate jobs', () => {
  // queueBulkTranslation's own use of the cancel is covered in bulk.test.ts: that file mocks the
  // review loader for the whole test process, so bulk can't run against this Payload here
  it('cancels a job left processing past the threshold, records why, and no longer counts it as pending', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: { title: 'O nás', slug: 'o-nas' }, context: { disableAutoTranslate: true } })
    const job = await strandJob(page.id, 30)
    const req = await editorReq()

    // Payload's runner never picks a processing job, so on its own it stays stuck
    await payload.jobs.run()
    expect((await readJob(job.id)).processing).toBe(true)

    // the review view's job counts cancel it first
    expect(await loadJobsProgress(req)).toMatchObject({ pending: 0, running: 0, failed: 1 })
    expect(await readJob(job.id)).toMatchObject({ processing: false, hasError: true, error: { cancelled: true } })

    const { docs } = await payload.find({ collection: TRANSLATION_STATUS_SLUG as never, where: { entity: { equals: `pages:${page.id}` } } })
    expect((docs[0] as { failure?: string }).failure).toStartWith('stopped: the job made no progress for over 10 minutes')

    // a new job for the same locale runs and translates it
    await payload.jobs.queue({
      workflow: TRANSLATE_WORKFLOW_SLUG,
      input: { id: page.id, collection: 'pages', fromLocale: 'sk', toLocales: ['cs'], updatedAt: new Date().toISOString(), resolver: 'echo' }
    })
    await payload.jobs.run()
    expect((await payload.findByID({ collection: 'pages', id: page.id, locale: 'cs', fallbackLocale: false })).title).toBe('O nás')
  })

  it('leaves a job alone while it is within the threshold', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: { title: 'Kontakt', slug: 'kontakt' }, context: { disableAutoTranslate: true } })
    const job = await strandJob(page.id, 5)
    const req = await editorReq()

    expect(await cancelStaleTranslateJobs(req)).toEqual([])
    expect(await loadJobsProgress(req)).toMatchObject({ pending: 1, running: 1 })
    expect(await readJob(job.id)).toMatchObject({ processing: true, hasError: false })

    expect(await cancelStaleTranslateJobs(req, { olderThanMinutes: 1 })).toEqual([job.id])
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
