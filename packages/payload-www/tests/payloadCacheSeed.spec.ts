import { describe, expect, it, vi } from 'vitest'

// a module rendered without the layout and page factories (a host's app/global-not-found.tsx) and
// without a seed of its own: every read fails the same way, whatever else ran before
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }))
const { getPayload } = vi.hoisted(() => ({ getPayload: vi.fn() }))
vi.mock('payload', () => ({ getPayload }))

const { queryGlobal, queryDocBySlug } = await import('../src/render/metadata/query')

describe('unseeded query cache', () => {
  it('throws on every read, saying what to call and where', async () => {
    for (const read of [
      () => queryGlobal({ globalSlug: 'site', locale: 'en' }),
      () => queryDocBySlug({ collectionSlug: 'pages', slug: '', locale: 'en' }),
      () => queryGlobal({ globalSlug: 'site', locale: 'en' })
    ]) {
      await expect(read()).rejects.toThrow(/seedPayloadCache\(\{ config \}\) must be called.*app\/global-not-found\.tsx.*at module level/)
    }
    expect(getPayload).not.toHaveBeenCalled()
  })
})
