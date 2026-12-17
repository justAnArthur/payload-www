import { afterAll, beforeAll, beforeEach, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'

import { translator } from '../src/index'
import { reviewEndpoints } from '../src/review/endpoints'
import { loadCollectionReview, loadGlobalsReview } from '../src/review/loadReview'

let payload: Payload
let available: string[] = []

beforeAll(async () => {
  const config = buildConfig({
    secret: 'available-locales-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: {
      defaultLocale: 'en',
      locales: ['en', 'sk', 'cs'],
      filterAvailableLocales: ({ locales }) => locales.filter((each) => available.includes(typeof each === 'string' ? each : each.code))
    },
    collections: [{ slug: 'pages', access: { read: () => true }, fields: [{ name: 'title', type: 'text', localized: true }] }],
    globals: [{ slug: 'header', access: { read: () => true }, fields: [{ name: 'label', type: 'text', localized: true }] }],
    plugins: [translator({ collections: ['pages'], globals: ['header'], resolvers: [{ key: 'echo', resolve: ({ texts }) => ({ success: true, translatedTexts: texts }) }] })],
    telemetry: false,
    logger: { options: { level: 'silent' } }
  })
  payload = await getPayload({ config, disableOnInit: false, key: 'available-locales' })
})

afterAll(async () => {
  await payload?.destroy()
})

const user = { id: 1, collection: 'users' } as never
const queuedLocales = async () => {
  const { docs } = await payload.find({ collection: 'payload-jobs', pagination: false })
  return docs.map(({ input }) => (input as { toLocales: string[] }).toLocales)
}

beforeEach(async () => {
  await payload.delete({ collection: 'payload-jobs', where: { id: { exists: true } } })
})

it('reviews only the available locales', async () => {
  available = ['en', 'sk']
  await payload.create({ collection: 'pages', locale: 'en', data: { title: 'Home' } })
  const pages = await loadCollectionReview({ req: await createLocalReq({ user }, payload), collectionSlug: 'pages' })
  expect([pages.locales, Object.keys(pages.entities[0].locales)]).toEqual([['sk'], ['sk']])
  const globals = await loadGlobalsReview({ req: await createLocalReq({ user }, payload), globalSlugs: ['header'] })
  expect(globals.locales).toEqual(['sk'])
})

it.each([
  [['en', 'sk'], [['sk'], ['sk']]],
  [['en'], []],
  [['en', 'sk', 'cs'], [['sk', 'cs'], ['sk', 'cs']]]
])('translates a publish into the available locales only: %j', async (locales, expected) => {
  available = locales
  await payload.create({ collection: 'pages', locale: 'en', data: { title: 'Home' }, user })
  await payload.updateGlobal({ slug: 'header', locale: 'en', data: { label: 'Menu' }, user })
  expect(await queuedLocales()).toEqual(expected)
})

it('refuses a bulk run into a locale that is not available', async () => {
  available = ['en', 'sk']
  const bulk = reviewEndpoints.find(({ path }) => path === '/translator/review/bulk')!
  const req = await createLocalReq({ user }, payload)
  const run = (locale: string) => bulk.handler({ ...req, json: async () => ({ tab: 'pages', locale }) } as unknown as PayloadRequest)
  await expect(run('cs')).rejects.toThrow('Bad Request')
  expect((await run('sk')).status).toBe(200)
})

it('still flags text in the language of a locale that is not available', async () => {
  // sqlite's schema push loads drizzle-kit, whose enumerable Array.prototype.random breaks eld (#47)
  Reflect.deleteProperty(Array.prototype, 'random')
  available = ['en', 'cs']
  const slovak = 'Vozidlo si môžete prevziať na ktorejkoľvek našej pobočke, stačí ak nám vopred zavoláte a dohodneme sa na všetkých podrobnostiach prenájmu.'
  const { id } = await payload.create({ collection: 'pages', locale: 'en', data: { title: 'You can pick the car up at any of our branches, just call us beforehand and we will agree on all the details of the rental.' } })
  await payload.update({ collection: 'pages', id, locale: 'cs', data: { title: slovak } })
  const { entities } = await loadCollectionReview({ req: await createLocalReq({ user }, payload), collectionSlug: 'pages' })
  const page = entities.find((each) => each.id === id)!
  expect(Object.keys(page.locales)).toEqual(['cs'])
  expect(page.locales.cs.summary.wrongLanguage).toBe(1)
})
