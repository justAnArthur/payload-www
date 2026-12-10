import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, getPayload, type Payload } from 'payload'

import { translator } from '../src/index'
import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import type { TranslateResolver } from '../src/resolvers/types'

type JobRow = {
  hasError?: boolean
  totalTried?: number
  completedAt?: string | null
  log?: { taskID: string; state: string }[]
}

/** resolver calls per target locale; `cs` fails transiently on its first call only */
const calls: Record<string, number> = {}
const flaky: TranslateResolver = {
  key: 'flaky',
  resolve: ({ localeTo, texts }) => {
    calls[localeTo] = (calls[localeTo] ?? 0) + 1
    if (localeTo === 'cs' && calls[localeTo] === 1) throw new Error('resolver unreachable')
    return { success: true, translatedTexts: texts }
  }
}

let payload: Payload

beforeAll(async () => {
  const config = buildConfig({
    secret: 'retry-restore-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: { defaultLocale: 'sk', locales: ['sk', 'cs', 'de'] },
    collections: [{
      slug: 'pages',
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'slug', type: 'text', localized: true, unique: true }
      ]
    }],
    plugins: [translator({ collections: ['pages'], globals: [], resolvers: [flaky] })],
    telemetry: false,
    // the cs failure is expected; its logs would only bury the test output
    logger: { options: { level: 'silent' } }
  })

  // its own key: other test files start their own Payload in the same process
  payload = await getPayload({ config, disableOnInit: false, key: 'retry-restore' })
})

afterAll(async () => {
  await payload?.destroy()
})

describe('retrying a translate job against the real Payload job runner', () => {
  it('runs only the failed locale again; the finished locale is restored from the job log', async () => {
    const page = await payload.create({
      collection: 'pages',
      locale: 'sk',
      data: { title: 'O nás', slug: 'o-nas' },
      context: { disableAutoTranslate: true }
    })

    const job = await payload.jobs.queue({
      workflow: TRANSLATE_WORKFLOW_SLUG,
      input: { id: page.id, collection: 'pages', fromLocale: 'sk', toLocales: ['cs', 'de'], updatedAt: String(page.updatedAt), resolver: 'flaky' }
    })

    // first run: cs throws, de still runs and is saved; the job stays open for a retry
    await payload.jobs.run()
    const afterFirst = await payload.findByID({ collection: 'payload-jobs', id: job.id, depth: 0 }) as unknown as JobRow
    expect(afterFirst.hasError).toBe(false)
    expect(afterFirst.completedAt ?? null).toBeNull()
    expect(calls).toEqual({ cs: 1, de: 1 })
    expect((await payload.findByID({ collection: 'pages', id: page.id, locale: 'de' })).title).toBe('O nás')

    // the retry: de's task id is complete in the log, so Payload restores it instead of running it
    await payload.jobs.run()
    const afterRetry = await payload.findByID({ collection: 'payload-jobs', id: job.id, depth: 0 }) as unknown as JobRow
    expect(afterRetry.hasError).toBe(false)
    expect(afterRetry.completedAt).toBeString()
    expect(calls).toEqual({ cs: 2, de: 1 })
    expect((await payload.findByID({ collection: 'pages', id: page.id, locale: 'cs' })).title).toBe('O nás')

    const deRuns = (afterRetry.log ?? []).filter(({ taskID, state }) => taskID.includes('-sk-de-') && state === 'succeeded')
    expect(deRuns).toHaveLength(1)
  })
})
