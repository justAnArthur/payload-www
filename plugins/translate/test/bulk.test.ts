import { describe, expect, it, mock } from 'bun:test'

const review = (coverage: Record<string, number>) =>
  Object.fromEntries(Object.entries(coverage).map(([locale, value]) => [locale, { summary: { coverage: value, slugMissing: false }, stale: false, reviewed: false }]))

mock.module('../src/review/loadReview', () => ({
  readLocales: () => ({ defaultLocale: 'en', targetLocales: ['sk', 'cs'] }),
  loadGlobalsReview: async () => ({ entities: [] }),
  loadCollectionReview: async () => ({
    totalPages: 1,
    entities: [
      { key: 'pages:1', id: 1, collectionSlug: 'pages', locales: review({ sk: 100, cs: 100 }) },
      { key: 'pages:2', id: 2, collectionSlug: 'pages', locales: review({ sk: 40, cs: 100 }) },
      { key: 'pages:3', id: 3, collectionSlug: 'pages', locales: review({ sk: 50, cs: 20 }) }
    ]
  })
}))

const { queueBulkTranslation } = await import('../src/review/bulk')

describe('queueBulkTranslation', () => {
  it('queues only incomplete locales and skips ones a pending job covers', async () => {
    const queued: any[] = []
    const req = {
      payload: {
        config: { custom: { translator: { resolvers: [{ key: 'openai' }], globals: [] } } },
        // the first find looks for stale running jobs; none here
        find: async ({ where }: any) => JSON.stringify(where).includes('"processing"')
          ? { docs: [] }
          : { docs: [{ input: { collection: 'pages', id: 3, toLocales: ['cs'] } }] },
        jobs: { queue: async (args: any) => queued.push(args.input) }
      }
    } as any

    const result = await queueBulkTranslation({ req, tab: 'pages', mode: 'untranslated' })

    expect(result).toEqual({ queuedDocuments: 2, queuedLocales: 2, skippedPending: 1 })
    expect(queued.map((each) => [each.id, each.toLocales, each.mode])).toEqual([[2, ['sk'], 'untranslated'], [3, ['sk'], 'untranslated']])
  })

  it('cancels a stale running job before reading what is pending, so its locale is queued again', async () => {
    const queued: any[] = []
    const calls: string[] = []
    const stuck = { id: 5, hasError: false, input: { collection: 'pages', id: 2, toLocales: ['sk'] } }
    const req = {
      payload: {
        config: { custom: { translator: { resolvers: [{ key: 'openai' }], globals: [] } } },
        logger: { warn: () => {} },
        collections: {},
        find: async ({ where }: any) => {
          const query = JSON.stringify(where)
          if (query.includes('"processing"')) {
            calls.push('find stale')
            return { docs: [stuck] }
          }
          if (query.includes('"in"')) return { docs: [stuck] }
          calls.push('find pending')
          return { docs: stuck.hasError ? [] : [stuck] }
        },
        jobs: {
          cancel: async () => {
            calls.push('cancel')
            Object.assign(stuck, { hasError: true, error: { cancelled: true } })
          },
          queue: async (args: any) => queued.push(args.input)
        }
      }
    } as any

    const result = await queueBulkTranslation({ req, tab: 'pages', locale: 'sk', mode: 'missing' })

    expect(calls).toEqual(['find stale', 'cancel', 'find pending'])
    expect(result.skippedPending).toBe(0)
    expect(queued.map((each) => [each.id, each.toLocales])).toEqual([[2, ['sk']], [3, ['sk']]])
  })

  it('fails naming the missing key when no resolver is configured', async () => {
    const req = {
      payload: {
        config: { custom: { translator: { resolvers: [], globals: [] } } },
        find: async () => ({ docs: [] }),
        jobs: { queue: async () => { throw new Error('should not queue') } }
      }
    } as any

    const run = queueBulkTranslation({ req, tab: 'pages', mode: 'untranslated' })
    await expect(run).rejects.toThrow('`translator({ resolvers })` is empty')
    await expect(run).rejects.toThrow('needs a non-blank OpenAI API key')
  })
})
