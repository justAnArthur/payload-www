import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

// each subpath (`/metadata`, `/render-pages`, …) is its own entry. Bundled without splitting, every
// entry carried its own copy of the query cache, so a seed through `/metadata` (global-not-found)
// left `/render-pages` (localesFromGlobal) unseeded unless a layout factory had run first.

vi.mock('server-only', () => ({}))
// a compiler placeholder outside Next; the code under test doesn't read it
vi.mock('next/root-params', () => ({ locale: async () => undefined }))
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }))
vi.mock('payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('payload')>()),
  getPayload: async () => ({
    config: { collections: [], globals: [{ slug: 'site', fields: [] }], blocks: [], custom: { payloadRevalidate: { lists: {}, options: {} } } },
    findGlobal: async () => ({ enabledLocales: ['sk', 'en'], defaultLocale: 'sk' })
  })
}))

const DIST = join(import.meta.dirname, '../dist')
const jsFiles = (dir: string) => existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => join(dir, f)) : []

describe('built dist', () => {
  it('is built', () => {
    expect(existsSync(join(DIST, 'metadata.js')), 'run `bun run build` first').toBe(true)
  })

  it('holds one copy of the query cache, shared by every subpath', () => {
    const copies = [...jsFiles(DIST), ...jsFiles(join(DIST, 'shared'))]
      .filter((file) => readFileSync(file, 'utf8').includes('must be called before any query getter'))

    expect(copies).toHaveLength(1)
  })

  it('a seed through /metadata serves localesFromGlobal from /render-pages', async () => {
    const metadata = await import(join(DIST, 'metadata.js'))
    const renderPages = await import(join(DIST, 'render-pages.js'))
    metadata.seedPayloadCache({ config: Promise.resolve({}) })

    const routing = { locales: ['en', 'sk', 'cs'], defaultLocale: 'en', localePrefix: 'as-needed' }
    expect(await renderPages.localesFromGlobal({ globalSlug: 'site' })(routing)).toEqual({ locales: ['sk', 'en'], defaultLocale: 'sk' })
  })
})
