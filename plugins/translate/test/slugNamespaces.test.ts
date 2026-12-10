import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, type CollectionConfig, getPayload, type Payload } from 'payload'

import { translator } from '../src/index'
import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import type { TranslateResolver } from '../src/resolvers/types'
import { TRANSLATION_STATUS_SLUG } from '../src/review/constants'

const echo: TranslateResolver = { key: 'echo', resolve: ({ texts }) => ({ success: true, translatedTexts: texts }) }

const withSlug = (slug: string): CollectionConfig => ({
  slug,
  fields: [
    { name: 'title', type: 'text', localized: true },
    { name: 'slug', type: 'text', localized: true, unique: true }
  ]
})

let payload: Payload

beforeAll(async () => {
  const config = buildConfig({
    secret: 'slug-namespaces-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] },
    // pages and posts both live at /<slug>; docs live under /docs/<slug>
    collections: [withSlug('pages'), withSlug('posts'), withSlug('docs')],
    plugins: [translator({ collections: ['pages', 'posts', 'docs'], globals: [], resolvers: [echo], slugNamespaces: [['pages', 'posts']] })],
    telemetry: false,
    logger: { options: { level: 'silent' } }
  })

  // its own key: other test files start their own Payload in the same process
  payload = await getPayload({ config, disableOnInit: false, key: 'slug-namespaces' })
})

afterAll(async () => {
  await payload?.destroy()
})

const create = (collection: 'pages' | 'posts' | 'docs', locale: string, slug: string) =>
  payload.create({ collection, locale, data: { title: slug, slug }, context: { disableAutoTranslate: true } })

const translate = async (collection: 'pages' | 'posts' | 'docs', id: number | string) => {
  await payload.jobs.queue({
    workflow: TRANSLATE_WORKFLOW_SLUG,
    input: { id, collection, fromLocale: 'sk', toLocales: ['cs'], updatedAt: new Date().toISOString(), resolver: 'echo' }
  })
  await payload.jobs.run()
  return payload.findByID({ collection, id, locale: 'cs', fallbackLocale: false })
}

const failure = async (collection: string, id: number | string) => {
  const { docs } = await payload.find({ collection: TRANSLATION_STATUS_SLUG as never, where: { entity: { equals: `${collection}:${id}` } } })
  return (docs[0] as { failure?: string } | undefined)?.failure
}

describe('slugNamespaces', () => {
  it('reports a clash with a document of another collection in the same namespace', async () => {
    const post = await create('posts', 'cs', 'kontakt')
    const page = await create('pages', 'sk', 'kontakt')

    expect((await translate('pages', page.id)).slug ?? null).toBeNull()
    expect(await failure('pages', page.id)).toBe(`slug clash: \`kontakt\` already belongs to posts #${post.id} in cs`)
  })

  it('still checks the collection itself first', async () => {
    const other = await create('posts', 'cs', 'novinky')
    const post = await create('posts', 'sk', 'novinky')

    await translate('posts', post.id)
    expect(await failure('posts', post.id)).toBe(`slug clash: \`novinky\` already belongs to posts #${other.id} in cs`)
  })

  it('keeps a collection outside every namespace to its own slugs', async () => {
    await create('pages', 'cs', 'cennik')
    const doc = await create('docs', 'sk', 'cennik')

    expect((await translate('docs', doc.id)).slug).toBe('cennik')
    expect(await failure('docs', doc.id) ?? null).toBeNull()
  })

  it('rejects a collection listed in two namespaces, or a namespace of one', () => {
    const config = { localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] } } as never
    const plugin = (slugNamespaces: string[][]) =>
      translator({ collections: [], globals: [], resolvers: [echo], slugNamespaces: slugNamespaces as never })(config)

    expect(() => plugin([['pages', 'posts'], ['posts', 'news']])).toThrow('`posts` is in more than one `slugNamespaces` entry')
    expect(() => plugin([['pages']])).toThrow('two or more collections')
  })

  it('fails at startup when a namespace names a collection that is missing or has no slug', async () => {
    const config = translator({ collections: [], globals: [], resolvers: [echo], slugNamespaces: [['pages', 'media']] })({
      localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] }
    } as never) as { onInit: (payload: unknown) => Promise<void> }

    const slugless = { config: { flattenedFields: [{ name: 'alt' }] } }
    const withSlugField = { config: { flattenedFields: [{ name: 'slug' }] } }

    await expect(config.onInit({ collections: { pages: withSlugField } })).rejects.toThrow('`media`, which is not in the Payload config')
    await expect(config.onInit({ collections: { pages: withSlugField, media: slugless } })).rejects.toThrow('`media`, which has no top-level `slug` field')
  })
})
