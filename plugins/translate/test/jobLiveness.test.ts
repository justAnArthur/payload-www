import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, createLocalReq, getPayload, type Payload } from 'payload'

import { translator } from '../src/index'
import { cancelStaleTranslateJobs } from '../src/jobs/cancelStaleTranslateJobs'
import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import type { TranslateResolver } from '../src/resolvers/types'

// 3 seconds: the heartbeat beats every 0.75 s
const STALE_MINUTES = 0.05

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** what the resolver does while a job translates; set per test */
let duringResolve: () => Promise<void> = async () => {}

const slow: TranslateResolver = {
  key: 'slow',
  resolve: async ({ texts }) => {
    await duringResolve()
    return { success: true, translatedTexts: texts.map((text) => `cs:${text}`) }
  }
}

let payload: Payload

beforeAll(async () => {
  const config = buildConfig({
    secret: 'job-liveness-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] },
    collections: [{ slug: 'pages', fields: [{ name: 'title', type: 'text', localized: true }] }],
    plugins: [translator({ collections: ['pages'], globals: [], resolvers: [slow], staleJobMinutes: STALE_MINUTES, autoTranslate: false })],
    telemetry: false,
    logger: { options: { level: 'silent' } }
  })

  payload = await getPayload({ config, disableOnInit: false, key: 'job-liveness' })
})

afterAll(async () => {
  await payload?.destroy()
})

const queueFor = async (title: string) => {
  const page = await payload.create({ collection: 'pages', locale: 'sk', data: { title }, context: { disableAutoTranslate: true } })
  const job = await payload.jobs.queue({
    workflow: TRANSLATE_WORKFLOW_SLUG,
    input: { id: page.id, collection: 'pages', fromLocale: 'sk', toLocales: ['cs'], updatedAt: new Date().toISOString(), resolver: 'slow' }
  })
  return { page, job }
}

const titleIn = async (id: number | string, locale: string) =>
  (await payload.findByID({ collection: 'pages', id, locale, fallbackLocale: false })).title ?? null

describe('a live translate job', () => {
  it('keeps its row fresh while a task runs longer than the threshold, so it is not cancelled', async () => {
    const { page, job } = await queueFor('Pomalá stránka')
    const cancelled: (number | string)[][] = []

    duringResolve = async () => {
      // past the threshold since the job was claimed; only the heartbeat keeps it live
      await sleep(4_500)
      cancelled.push(await cancelStaleTranslateJobs(await createLocalReq({}, payload)))
    }

    await payload.jobs.run()

    expect(cancelled).toEqual([[]])
    expect((await payload.findByID({ collection: 'payload-jobs', id: job.id, depth: 0 }) as { completedAt?: string }).completedAt).toBeString()
    expect(await titleIn(page.id, 'cs')).toBe('cs:Pomalá stránka')
  }, 15_000)

  it('does not write its translation once it was cancelled, so it never races its replacement', async () => {
    const { page, job } = await queueFor('Zrušená stránka')

    // cancelled as stale while it worked, e.g. by a threshold set below the real run time
    duringResolve = async () => {
      await payload.jobs.cancelByID({ id: job.id })
    }

    await payload.jobs.run()

    expect(await titleIn(page.id, 'cs')).toBeNull()
    expect(await payload.findByID({ collection: 'payload-jobs', id: job.id, depth: 0 })).toMatchObject({ hasError: true, error: { cancelled: true } })
  })

  it('does not start when it was cancelled while it waited in a batch', async () => {
    let resolved = 0
    duringResolve = async () => { resolved++ }

    const { page, job } = await queueFor('Čakajúca stránka')
    // Payload marks every job of a batch processing up front; this one was cancelled before its turn
    await payload.db.updateJobs({ id: job.id, data: { processing: true } as never, req: {} })
    await payload.jobs.cancelByID({ id: job.id })
    await payload.db.updateJobs({ id: job.id, data: { processing: false, hasError: false } as never, req: {} })

    await payload.jobs.run()

    expect(resolved).toBe(0)
    expect(await titleIn(page.id, 'cs')).toBeNull()
  })
})
