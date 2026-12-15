import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Forbidden, NotFound } from 'payload'

// every getter runs in a 'use cache' scope, so what it returns is cached for weeks: a failed read
// must reject (Next caches no rejected entry), and only a document that is really absent gives null
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }))

const { getPayload } = vi.hoisted(() => ({ getPayload: vi.fn() }))
vi.mock('payload', async (importOriginal) => ({ ...(await importOriginal<typeof import('payload')>()), getPayload }))

const dbDown = () => new Error('Connection terminated due to connection timeout')

type Doc = { id: number; slug: string; _status: 'draft' | 'published' }
const docs: Doc[] = [
  { id: 1, slug: 'home', _status: 'published' },
  { id: 2, slug: 'draft-only', _status: 'draft' }
]

const findGlobal = vi.fn()
const find = vi.fn()

// payload's findByID: disableErrors turns a denied read and a missing document into null, and
// nothing else; a failed database read throws either way
const findByID = vi.fn(async ({ id, overrideAccess = true, disableErrors = false }: { id: number; overrideAccess?: boolean; disableErrors?: boolean }) => {
  const doc = docs.find((doc) => doc.id === id)
  if (!doc) {
    if (disableErrors) return null
    throw new NotFound()
  }
  if (!overrideAccess && doc._status !== 'published') {
    if (disableErrors) return null
    throw new Forbidden()
  }
  return doc
})

const fakePayload = {
  config: { collections: [{ slug: 'pages', fields: [] }], globals: [{ slug: 'header', fields: [] }, { slug: 'footer', fields: [], versions: { drafts: { autosave: true } } }], blocks: [], custom: { payloadRevalidate: { lists: {}, options: {} } } },
  find,
  findByID,
  findGlobal
}

const { queryAllDocs, queryAllLocaleSlugs, queryDocByID, queryDocBySlug, queryDocs, queryGlobal, SEED_RETRY_COOLDOWN_MS, seedPayloadCache } =
  await import('../src/render/metadata/query')

beforeEach(() => {
  findGlobal.mockReset().mockResolvedValue({ id: 1, nav: [] })
  find.mockReset().mockImplementation(async ({ where }: { where?: { slug?: { equals?: string | null } } }) => {
    const matching = docs.filter((doc) => doc._status === 'published' && (!where?.slug || doc.slug === where.slug.equals))
    return { docs: matching, totalDocs: matching.length, page: 1, totalPages: 1 }
  })
  findByID.mockClear()
})

describe('seedPayloadCache', () => {
  // runs first: the seed is module state, and every later test reads through it
  const read = () => queryGlobal({ globalSlug: 'header', locale: 'en' })

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterAll(() => {
    vi.useRealTimers()
  })

  it('starts once for every read that arrives while it connects', async () => {
    let fail!: (error: Error) => void
    getPayload.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    seedPayloadCache({ config: Promise.resolve({} as never) })

    const reads = Array.from({ length: 5 }, read)
    await vi.waitFor(() => expect(getPayload).toHaveBeenCalledTimes(1))
    fail(dbDown())

    const results = await Promise.allSettled(reads)
    expect(results.every((result) => result.status === 'rejected' && /connection timeout/.test(String(result.reason)))).toBe(true)
    expect(getPayload).toHaveBeenCalledTimes(1)
  })

  it('answers a read within the cooldown with the failed start, without connecting again', async () => {
    vi.setSystemTime(Date.now() + SEED_RETRY_COOLDOWN_MS - 1)

    await expect(read()).rejects.toThrow(/connection timeout/)
    expect(getPayload).toHaveBeenCalledTimes(1)
  })

  it('connects once more after the cooldown, however many reads arrive together', async () => {
    getPayload.mockResolvedValue(fakePayload)
    vi.setSystemTime(Date.now() + 1)

    const results = await Promise.all(Array.from({ length: 5 }, read))
    expect(results).toEqual(Array(5).fill(expect.objectContaining({ id: 1 })))
    expect(getPayload).toHaveBeenCalledTimes(2)
  })
})

describe('a failed read rejects instead of giving null', () => {
  it('queryGlobal', async () => {
    findGlobal.mockRejectedValueOnce(dbDown())

    await expect(queryGlobal({ globalSlug: 'header', locale: 'en' })).rejects.toThrow(/connection timeout/)
  })

  it('queryGlobal with a slug the config does not have', async () => {
    findGlobal.mockRejectedValueOnce(new Error("The global with slug settngs can't be found."))

    await expect(queryGlobal({ globalSlug: 'settngs', locale: 'en' })).rejects.toThrow(/can't be found/)
  })

  it('queryDocBySlug', async () => {
    find.mockRejectedValueOnce(dbDown())

    await expect(queryDocBySlug({ collectionSlug: 'pages', slug: 'home', locale: 'en' })).rejects.toThrow(/connection timeout/)
  })

  it('queryDocs', async () => {
    find.mockRejectedValueOnce(dbDown())

    await expect(queryDocs({ collectionSlug: 'pages', locale: 'en' })).rejects.toThrow(/connection timeout/)
  })

  it('queryDocByID', async () => {
    findByID.mockRejectedValueOnce(dbDown())

    await expect(queryDocByID({ collectionSlug: 'pages', id: 1, locale: 'en' })).rejects.toThrow(/connection timeout/)
  })

  it('queryAllDocs', async () => {
    findByID.mockRejectedValueOnce(dbDown())

    await expect(queryAllDocs({ collectionSlug: 'pages', locale: 'en' })).rejects.toThrow(/connection timeout/)
  })

  it('queryAllLocaleSlugs', async () => {
    findByID.mockRejectedValueOnce(dbDown())

    await expect(queryAllLocaleSlugs({ collectionSlug: 'pages', id: 1 })).rejects.toThrow(/connection timeout/)
  })

  it('reads again on the next call', async () => {
    findGlobal.mockRejectedValueOnce(dbDown())

    await expect(queryGlobal({ globalSlug: 'header', locale: 'en' })).rejects.toThrow()
    await expect(queryGlobal({ globalSlug: 'header', locale: 'en' })).resolves.toMatchObject({ id: 1 })
  })
})

describe('an absent document gives null', () => {
  it('queryDocByID with an id no document has (NotFound)', async () => {
    expect(await queryDocByID({ collectionSlug: 'pages', id: 404, locale: 'en' })).toBeNull()
  })

  it('queryDocByID with a document the public cannot read (Forbidden)', async () => {
    expect(await queryDocByID({ collectionSlug: 'pages', id: 2, locale: 'en' })).toBeNull()
  })

  it('queryAllLocaleSlugs with an id no document has', async () => {
    expect(await queryAllLocaleSlugs({ collectionSlug: 'pages', id: 404 })).toBeNull()
  })

  it('queryDocBySlug with a slug no document has', async () => {
    expect(await queryDocBySlug({ collectionSlug: 'pages', slug: 'missing', locale: 'en' })).toBeNull()
  })
})

describe('a global with drafts is public only while published', () => {
  const read = (globalSlug: string, draft?: boolean) => queryGlobal({ globalSlug, locale: 'en', draft })

  it('gives a published one', async () => {
    findGlobal.mockResolvedValueOnce({ id: 1, _status: 'published' })
    expect(await read('footer')).toMatchObject({ id: 1 })
  })

  it('gives null for one that was unpublished', async () => {
    findGlobal.mockResolvedValueOnce({ id: 1, _status: 'draft' })
    expect(await read('footer')).toBeNull()
  })

  it('gives null for one that was never saved, which payload answers with its defaults', async () => {
    findGlobal.mockResolvedValueOnce({ _status: 'draft' })
    expect(await read('footer')).toBeNull()
  })

  it('gives the draft in draft mode', async () => {
    findGlobal.mockResolvedValueOnce({ id: 1, _status: 'draft' })
    expect(await read('footer', true)).toMatchObject({ id: 1 })
  })

  it('gives a global without drafts, and leaves its read access out', async () => {
    expect(await read('header')).toMatchObject({ id: 1 })
    expect(findGlobal).toHaveBeenCalledWith(expect.not.objectContaining({ overrideAccess: false }))
  })
})
