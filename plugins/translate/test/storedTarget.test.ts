import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, createLocalReq, getPayload, type Payload } from 'payload'

import { translator } from '../src/index'
import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import type { TranslateResolver } from '../src/resolvers/types'
import { loadEntityLocaleReview } from '../src/review/loadReview'

/** marks what it translated, so a kept value and a translated one differ */
const mark: TranslateResolver = { key: 'mark', resolve: ({ texts }) => ({ success: true, translatedTexts: texts.map((text) => `cs:${text}`) }) }

let payload: Payload
let user: Record<string, unknown>

beforeAll(async () => {
  const config = buildConfig({
    secret: 'stored-target-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] },
    collections: [{
      slug: 'pages',
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'internal', type: 'text', localized: true, hidden: true },
        { name: 'editorOnly', type: 'text', localized: true, access: { read: () => false } },
        { name: 'cta', type: 'text', localized: true, defaultValue: 'Čítať ďalej' },
        { name: 'featured', type: 'checkbox', localized: true, defaultValue: false },
        { name: 'style', type: 'select', localized: true, defaultValue: 'a', options: ['a', 'b'] },
        { name: 'meta', type: 'group', localized: true, fields: [{ name: 'priority', type: 'number', defaultValue: 1 }] },
        {
          name: 'layout', type: 'blocks', localized: true,
          blocks: [{ slug: 'hero', fields: [{ name: 'heading', type: 'text' }, { name: 'note', type: 'text' }, { name: 'dark', type: 'checkbox', defaultValue: false }] }]
        }
      ]
    }],
    plugins: [translator({ collections: ['pages'], globals: [], resolvers: [mark], autoTranslate: false, languageDetection: false })],
    telemetry: false,
    logger: { options: { level: 'silent' } }
  })

  payload = await getPayload({ config, disableOnInit: false, key: 'stored-target' })
  user = await payload.create({ collection: 'users', data: { email: 'editor@example.com', password: 'test-only' } }) as never
})

afterAll(async () => {
  await payload?.destroy()
})

const translate = async (id: number | string, mode = 'missing') => {
  await payload.jobs.queue({
    workflow: TRANSLATE_WORKFLOW_SLUG,
    input: { id, collection: 'pages', fromLocale: 'sk', toLocales: ['cs'], updatedAt: new Date().toISOString(), resolver: 'mark', mode }
  })
  await payload.jobs.run()
  return payload.findByID({ collection: 'pages', id, locale: 'cs', fallbackLocale: false, depth: 0 }) as Promise<Record<string, any>>
}

const source = {
  title: 'Domov', cta: 'Kontaktujte nás', featured: true, style: 'b' as const, meta: { priority: 5 },
  layout: [{ blockType: 'hero' as const, heading: 'Vitajte', note: 'Poznámka', dark: true }]
}

describe('a target locale that was never saved', () => {
  it('gets the source values, not the defaults afterRead fills in', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: source, context: { disableAutoTranslate: true } })

    // what afterRead shows for the unsaved locale: defaults, which used to count as set
    const before = await payload.findByID({ collection: 'pages', id: page.id, locale: 'cs', fallbackLocale: false, depth: 0 }) as Record<string, any>
    expect(before).toMatchObject({ cta: 'Čítať ďalej', featured: false, style: 'a', meta: { priority: 1 } })

    const cs = await translate(page.id)

    expect(cs).toMatchObject({ title: 'cs:Domov', cta: 'cs:Kontaktujte nás', featured: true, style: 'b', meta: { priority: 5 } })
    expect(cs.layout).toMatchObject([{ blockType: 'hero', heading: 'cs:Vitajte', note: 'cs:Poznámka', dark: true }])
  })

  it('keeps every value a saved target locale holds, defaults included', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: source, context: { disableAutoTranslate: true } })
    // an editor saves the cs locale, choosing the default values on purpose
    await payload.update({
      collection: 'pages', id: page.id, locale: 'cs', context: { disableAutoTranslate: true },
      data: { title: 'Úvod', cta: 'Čítať ďalej', featured: false, style: 'a', meta: { priority: 1 } }
    })

    const cs = await translate(page.id)

    expect(cs).toMatchObject({ title: 'Úvod', cta: 'Čítať ďalej', featured: false, style: 'a', meta: { priority: 1 } })
  })
})

describe('rows the target locale already has', () => {
  it('missing mode leaves a localized blocks field the target has rows in alone; untranslated fills the empty fields of rows that line up', async () => {
    const page = await payload.create({
      collection: 'pages', locale: 'sk', context: { disableAutoTranslate: true },
      data: { ...source, layout: [{ blockType: 'hero', heading: 'Vitajte', note: 'Nová poznámka', dark: true }] }
    })
    // cs has its own layout: one row that lines up with the source and leaves `note` empty
    await payload.update({
      collection: 'pages', id: page.id, locale: 'cs', context: { disableAutoTranslate: true },
      data: { title: 'Úvod', layout: [{ blockType: 'hero', heading: 'Vítejte', dark: false }] }
    })
    const stored = async () => (await payload.db.findOne<Record<string, any>>({ collection: 'pages', where: { id: { equals: page.id } }, locale: 'all' }))?.layout?.cs

    const req = await createLocalReq({ user: { ...user, collection: 'users' } as never }, payload)
    const before = await loadEntityLocaleReview({ req, entity: `pages:${page.id}`, locale: 'cs' })
    // saving cs stored `cta`'s default with it, so `cta` is set; the empty row field is what `untranslated` fills
    expect(before.fields.filter((each) => each.state === 'missing').map((each) => each.path)).toEqual(['layout[0](hero).note'])

    const rows = await stored()
    const cs = await translate(page.id, 'missing')
    expect(cs.layout).toMatchObject([{ blockType: 'hero', heading: 'Vítejte', dark: false }])
    expect(cs.layout[0].note ?? null).toBeNull()
    // not even rewritten: same rows, same ids
    expect(await stored()).toEqual(rows)

    const filled = await translate(page.id, 'untranslated')
    expect(filled.layout).toMatchObject([{ blockType: 'hero', heading: 'Vítejte', note: 'cs:Nová poznámka', dark: false }])
    expect(filled.layout).toHaveLength(1)

    const after = await loadEntityLocaleReview({ req, entity: `pages:${page.id}`, locale: 'cs' })
    expect(after.summary.missing).toBe(0)
  })

  it('missing mode copies and translates every row into a target that has none, and leaves them alone once the source changes', async () => {
    const page = await payload.create({
      collection: 'pages', locale: 'sk', context: { disableAutoTranslate: true },
      data: { ...source, layout: [{ blockType: 'hero', heading: 'Vitajte', dark: true }, { blockType: 'hero', heading: 'Služby', note: 'Poznámka' }] }
    })

    const cs = await translate(page.id)
    expect(cs.layout).toMatchObject([
      { blockType: 'hero', heading: 'cs:Vitajte', dark: true },
      { blockType: 'hero', heading: 'cs:Služby', note: 'cs:Poznámka' }
    ])

    // sk changes its blocks: cs keeps the rows it got
    await payload.update({
      collection: 'pages', id: page.id, locale: 'sk', context: { disableAutoTranslate: true },
      data: { layout: [{ blockType: 'hero', heading: 'Nový úvod', note: 'Nová poznámka' }, { blockType: 'hero', heading: 'Služby', note: 'Iná' }] }
    })
    const again = await translate(page.id)
    expect(again.layout).toEqual(cs.layout)
  })

  it('leaves rows that do not line up alone, and does not count them as missing', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: source, context: { disableAutoTranslate: true } })
    await payload.update({
      collection: 'pages', id: page.id, locale: 'cs', context: { disableAutoTranslate: true },
      data: { title: 'Úvod', cta: 'Více', layout: [{ blockType: 'hero', heading: 'Jen v češtině' }, { blockType: 'hero', heading: 'Druhý' }] }
    })

    const req = await createLocalReq({ user: { ...user, collection: 'users' } as never }, payload)
    expect((await loadEntityLocaleReview({ req, entity: `pages:${page.id}`, locale: 'cs' })).summary.missing).toBe(0)

    for (const mode of ['missing', 'untranslated', 'all']) {
      const cs = await translate(page.id, mode)
      expect(cs.layout.map((row: { heading: string }) => row.heading)).toEqual(['Jen v češtině', 'Druhý'])
    }
  })
})

describe('values afterRead hides', () => {
  it('are neither shown in the review view nor written over by a job', async () => {
    const page = await payload.create({
      collection: 'pages', locale: 'sk', context: { disableAutoTranslate: true },
      data: { ...source, internal: 'Interné', editorOnly: 'Len pre redakciu' }
    })
    await payload.update({
      collection: 'pages', id: page.id, locale: 'cs', context: { disableAutoTranslate: true },
      data: { title: 'Úvod', internal: 'tajné cs', editorOnly: 'skryté cs' }
    })

    const req = await createLocalReq({ user: { ...user, collection: 'users' } as never }, payload)
    const review = await loadEntityLocaleReview({ req, entity: `pages:${page.id}`, locale: 'cs' })
    expect(review.fields.map((each) => each.path)).not.toContain('editorOnly')
    expect(review.fields.map((each) => each.path)).not.toContain('internal')
    expect(JSON.stringify(review)).not.toContain('skryté cs')
    expect(JSON.stringify(review)).not.toContain('tajné cs')

    // jobs read with overrideAccess, so only `hidden` stays out of their sight; even `all` mode,
    // which re-translates every text it sees, leaves it alone
    await translate(page.id, 'all')

    const stored = await payload.db.findOne({ collection: 'pages', where: { id: { equals: page.id } }, req: {} }) as Record<string, any>
    expect(stored.internal.cs).toBe('tajné cs')
  })
})
