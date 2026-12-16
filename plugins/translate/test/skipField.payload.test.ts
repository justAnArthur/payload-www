import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { BlocksFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, type Field, type Payload } from 'payload'

import { translator } from '../src/index'
import { TRANSLATE_WORKFLOW_SLUG } from '../src/jobs/constants'
import type { TranslateResolver } from '../src/resolvers/types'

/** marks what it translated, so a translated value and a copied one differ */
const mark: TranslateResolver = { key: 'mark', resolve: ({ texts }) => ({ success: true, translatedTexts: texts.map((text) => `cs:${text}`) }) }

const skip = { custom: { translator: { skip: true } } }

const fields: Field[] = [
  { name: 'title', type: 'text', localized: true },
  { name: 'ga4', type: 'text', localized: true, ...skip },
  { name: 'email', type: 'email', localized: true, ...skip },
  {
    name: 'offices', type: 'array', localized: true,
    fields: [{ name: 'city', type: 'text' }, { name: 'phone', type: 'text', ...skip }]
  },
  {
    name: 'content', type: 'richText', localized: true,
    editor: lexicalEditor({
      features: ({ defaultFeatures }) => [...defaultFeatures, BlocksFeature({
        blocks: [{ slug: 'office', fields: [{ name: 'heading', type: 'text' }, { name: 'phone', type: 'text', ...skip }] }]
      })]
    })
  }
]

/**
 * one global per test: a global is a single row, and what the target locale lacks matters here, so
 * every test needs one that was never saved in it. saving nulls is not the same as never saved
 */
const globals = { missing: 'site-missing', all: 'site-all' } as const

let payload: Payload

beforeAll(async () => {
  const config = buildConfig({
    secret: 'skip-field-test',
    db: sqliteAdapter({ client: { url: ':memory:' }, push: true }),
    localization: { defaultLocale: 'sk', locales: ['sk', 'cs'] },
    editor: lexicalEditor(),
    collections: [{ slug: 'pages', fields }],
    globals: Object.values(globals).map((slug) => ({ slug, fields })),
    plugins: [translator({
      collections: ['pages'], globals: Object.values(globals), resolvers: [mark],
      // a block in rich text is translated by the host: this one queues its heading and phone
      _options: {
        additionalTraverseRichText: ({ onText, siblingData }) => {
          const data = siblingData?.fields as Record<string, unknown> | undefined
          if (siblingData?.type !== 'block' || !data) return
          onText(data, 'heading')
          onText(data, 'phone')
        }
      },
      autoTranslate: false,
      languageDetection: false
    })],
    telemetry: false,
    logger: { options: { level: 'silent' } }
  })

  payload = await getPayload({ config, disableOnInit: false, key: 'skip-field' })
})

afterAll(async () => {
  await payload?.destroy()
})

const lexical = (heading: string, phone: string) => ({
  root: {
    type: 'root', direction: null, format: '', indent: 0, version: 1,
    children: [
      { type: 'paragraph', direction: null, format: '', indent: 0, version: 1, textFormat: 0, textStyle: '', children: [{ type: 'text', text: 'Úvod', detail: 0, format: 0, mode: 'normal', style: '', version: 1 }] },
      { type: 'block', format: '', version: 2, fields: { id: '65f000000000000000000001', blockName: '', blockType: 'office', heading, phone } }
    ]
  }
})

const source = {
  title: 'Domov',
  ga4: 'G-SKSKSKSK',
  email: 'info@example.sk',
  offices: [{ city: 'Bratislava', phone: '+421 900 000 000' }],
  content: lexical('Pobočka', '+421 2 000')
}

type Target = { collection: 'pages'; id: number | string } | { global: typeof globals[keyof typeof globals] }

const read = (target: Target, locale: 'sk' | 'cs') => ('global' in target
  ? payload.findGlobal({ slug: target.global, locale, fallbackLocale: false, depth: 0 })
  : payload.findByID({ collection: target.collection, id: target.id, locale, fallbackLocale: false, depth: 0 })) as Promise<Record<string, any>>

const save = (target: Target, locale: 'sk' | 'cs', data: Record<string, unknown>) => 'global' in target
  ? payload.updateGlobal({ slug: target.global, locale, data, context: { disableAutoTranslate: true } })
  : payload.update({ collection: target.collection, id: target.id, locale, data, context: { disableAutoTranslate: true } })

const translate = async (target: Target, mode: 'missing' | 'all') => {
  await payload.jobs.queue({
    workflow: TRANSLATE_WORKFLOW_SLUG,
    input: { ...('global' in target ? { global: target.global } : { id: target.id, collection: target.collection }), fromLocale: 'sk', toLocales: ['cs'], updatedAt: new Date().toISOString(), resolver: 'mark', mode }
  })
  await payload.jobs.run()
  return read(target, 'cs')
}

const blockOf = (doc: Record<string, any>) => doc.content.root.children[1].fields

const targets: [string, (test: keyof typeof globals) => Promise<Target>][] = [
  ['a collection document', async () => {
    const page = await payload.create({ collection: 'pages', locale: 'sk', data: source, context: { disableAutoTranslate: true } })
    return { collection: 'pages', id: page.id }
  }],
  ['a global', async (test) => {
    await payload.updateGlobal({ slug: globals[test], locale: 'sk', data: source, context: { disableAutoTranslate: true } })
    return { global: globals[test] }
  }]
]

for (const [name, create] of targets) {
  describe(`skipped fields of ${name}, through a real save`, () => {
    it('are left empty in missing mode, while the rest is translated', async () => {
      const target = await create('missing')

      const cs = await translate(target, 'missing')

      expect(cs.title).toBe('cs:Domov')
      expect(cs.ga4 ?? null).toBeNull()
      expect(cs.email ?? null).toBeNull()
      expect(cs.offices).toHaveLength(1)
      expect(cs.offices[0].city).toBe('cs:Bratislava')
      expect(cs.offices[0].phone ?? null).toBeNull()
      expect(blockOf(cs).heading).toBe('cs:Pobočka')
      expect(blockOf(cs).phone ?? null).toBeNull()

      // the source keeps its own values
      expect(await read(target, 'sk')).toMatchObject({ ga4: 'G-SKSKSKSK', email: 'info@example.sk', offices: [{ phone: '+421 900 000 000' }] })
    })

    it('keep the values the target locale has in all mode', async () => {
      const target = await create('all')
      await translate(target, 'missing')
      const before = await read(target, 'cs')
      await save(target, 'cs', {
        ga4: 'G-CZCZCZCZ',
        email: 'info@example.cz',
        offices: [{ ...before.offices[0], phone: '+420 500 000 000' }],
        content: lexical('Stará', '+420 5 000')
      })

      const cs = await translate(target, 'all')

      expect(cs).toMatchObject({ title: 'cs:Domov', ga4: 'G-CZCZCZCZ', email: 'info@example.cz' })
      expect(cs.offices[0]).toMatchObject({ city: 'cs:Bratislava', phone: '+420 500 000 000' })
      expect(blockOf(cs)).toMatchObject({ heading: 'cs:Pobočka', phone: '+420 5 000' })
    })
  })
}
