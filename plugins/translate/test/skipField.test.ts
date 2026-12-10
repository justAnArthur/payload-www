import { describe, expect, it } from 'bun:test'
import type { Field } from 'payload'

import { collectTranslatableFields } from '../src/review/collectTranslatableFields'
import { computeStatus } from '../src/review/computeStatus'
import { translateOperation } from '../src/translate/operation'
import { traverseFields } from '../src/translate/traverseFields'
import type { ValueToTranslate } from '../src/translate/types'
import type { TranslateResolver } from '../src/resolvers/types'
import { storedDoc } from './helpers/storedDoc'

const skip = { custom: { translator: { skip: true } } }

const run = (fields: Field[], dataFrom: Record<string, unknown>, translatedData: Record<string, unknown>, mode: { emptyOnly?: boolean; retranslateIdentical?: boolean } = {}) => {
  const values: ValueToTranslate[] = []
  const syncedValues = { count: 0 }
  traverseFields({ dataFrom, fields, translatedData, valuesToTranslate: values, syncedValues, ...mode })
  values.forEach((each) => each.onTranslate(`T(${each.value})`))
  return { values, syncedValues }
}

const modes = {
  all: {},
  untranslated: { emptyOnly: true, retranslateIdentical: true },
  missing: { emptyOnly: true }
}

// one of each kind of value a per-site identifier is stored as
const identifiers = [
  { name: 'ga4', type: 'text', localized: true, ...skip },
  { name: 'note', type: 'textarea', localized: true, ...skip },
  { name: 'mail', type: 'email', localized: true, ...skip },
  { name: 'phone', type: 'number', localized: true, ...skip },
  { name: 'map', type: 'point', localized: true, ...skip },
  { name: 'meta', type: 'json', localized: true, ...skip },
  { name: 'legal', type: 'richText', localized: true, ...skip },
  { name: 'contact', type: 'group', localized: true, ...skip, fields: [{ name: 'url', type: 'text' }] }
] as unknown as Field[]

const identifierSource = {
  ga4: 'G-SKSKSKSK',
  note: 'Prevádzka Bratislava',
  mail: 'info@example.sk',
  phone: 421900000000,
  map: [17.1, 48.1],
  meta: { label: 'Slovensko' },
  legal: { root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Obchodné podmienky' }] }] } },
  contact: { url: 'https://example.sk' }
}

describe('a field marked custom.translator.skip', () => {
  for (const [name, mode] of Object.entries(modes)) {
    it(`is neither translated nor copied into an empty target in ${name} mode`, () => {
      const fields = [...identifiers, { name: 'title', type: 'text', localized: true }] as Field[]
      const target: Record<string, unknown> = {}

      const { values, syncedValues } = run(fields, { ...identifierSource, title: 'Nadpis' }, target, mode)

      expect(values.map((each) => each.path)).toEqual(['title'])
      expect(syncedValues.count).toBe(0)
      expect(target).toEqual({ title: 'T(Nadpis)' })
    })
  }

  it('keeps the value the target locale already has', () => {
    const target: Record<string, unknown> = { ga4: 'G-CZCZCZCZ', mail: 'info@example.cz' }
    run(identifiers, identifierSource, target)
    expect(target).toEqual({ ga4: 'G-CZCZCZCZ', mail: 'info@example.cz' })
  })

  it('keeps the older custom.translatorSkip spelling working', () => {
    const fields = [{ name: 'ga4', type: 'text', localized: true, custom: { translatorSkip: true } }] as Field[]
    expect(run(fields, { ga4: 'G-SKSKSKSK' }, {}).values).toHaveLength(0)
  })

  it('skips everything inside a skipped named tab and a skipped row', () => {
    const fields = [
      { type: 'tabs', tabs: [
        { name: 'tracking', ...skip, fields: [{ name: 'ga4', type: 'text', localized: true }] },
        { label: 'Content', fields: [{ name: 'title', type: 'text', localized: true }] }
      ] },
      { type: 'row', ...skip, fields: [{ name: 'phone', type: 'text', localized: true }] }
    ] as unknown as Field[]
    const target: Record<string, unknown> = {}

    const { values } = run(fields, { tracking: { ga4: 'G-SKSKSKSK' }, title: 'Nadpis', phone: '+421 900 000 000' }, target)

    expect(values.map((each) => each.path)).toEqual(['title'])
    expect(target).toEqual({ title: 'T(Nadpis)' })
  })

  it('leaves the field out of rows built for a locale that has none', () => {
    const fields = [{
      name: 'offices', type: 'array', localized: true,
      fields: [
        { name: 'city', type: 'text' },
        { name: 'email', type: 'email', ...skip },
        { name: 'contact', type: 'group', fields: [{ name: 'phone', type: 'text', ...skip }, { name: 'hours', type: 'text' }] },
        { type: 'row', ...skip, fields: [{ name: 'lat', type: 'number' }, { name: 'lng', type: 'number' }] },
        { type: 'collapsible', label: 'Ids', fields: [{ name: 'placeId', type: 'text', ...skip }] }
      ]
    }] as unknown as Field[]
    const target: Record<string, unknown> = {}

    run(fields, { offices: [{ id: 'a', city: 'Bratislava', email: 'ba@example.sk', contact: { phone: '+421', hours: 'Po–Pi' }, lat: 48.1, lng: 17.1, placeId: 'ChIJ' }] }, target, modes.missing)

    const row = (target.offices as Record<string, unknown>[])[0]
    expect(row).toMatchObject({ city: 'T(Bratislava)', contact: { hours: 'T(Po–Pi)' } })
    for (const key of ['email', 'lat', 'lng', 'placeId']) expect(row).not.toHaveProperty(key)
    expect(row.contact).not.toHaveProperty('phone')
    expect(row.id).not.toBe('a')
  })

  it('leaves a localized field out of a shared array row cloned from the source', () => {
    const fields = [{
      name: 'members', type: 'array',
      fields: [{ name: 'name', type: 'text', localized: true }, { name: 'email', type: 'text', localized: true, ...skip }]
    }] as unknown as Field[]
    const target: Record<string, unknown> = {}

    run(fields, { members: [{ id: 'a', name: 'Riaditeľ', email: 'boss@example.sk' }] }, target)

    expect((target.members as Record<string, unknown>[])[0]).toEqual({ id: 'a', name: 'T(Riaditeľ)' })
  })

  it('is not part of the review, so an empty target does not lower the coverage', () => {
    const config = { slug: 'site', fields: [...identifiers, { name: 'title', type: 'text', localized: true }] } as any

    const fields = collectTranslatableFields({ config, dataFrom: { ...identifierSource, title: 'Nadpis' }, dataTarget: { title: 'Title' } })

    expect(fields.map((each) => each.path)).toEqual(['title'])
    expect(computeStatus(fields).summary).toMatchObject({ total: 1, missing: 0, coverage: 100 })
  })

  it('never reaches the stored target through the translate operation', async () => {
    const upper: TranslateResolver = { key: 'u', resolve: ({ texts }) => ({ success: true, translatedTexts: texts.map((each) => each.toUpperCase()) }) }
    const docs = { sk: { id: 1, title: 'Nadpis', ga4: 'G-SKSKSKSK' }, cs: { id: 1 } }
    const updates: Record<string, unknown>[] = []
    const req = {
      payload: {
        logger: { info: () => {}, warn: () => {}, error: () => {} },
        config: {
          collections: [{ slug: 'pages', fields: [{ name: 'title', type: 'text', localized: true }, { name: 'ga4', type: 'text', localized: true, ...skip }] }],
          globals: [],
          custom: { translator: { resolvers: [upper] } }
        },
        findByID: async ({ locale }: { locale: 'sk' | 'cs' }) => structuredClone(docs[locale]),
        update: async ({ data }: { data: Record<string, unknown> }) => { updates.push(data); return data },
        db: { findOne: async () => storedDoc(docs) }
      }
    } as any

    const result = await translateOperation({ req, collectionSlug: 'pages', id: 1, locale: 'cs', localeFrom: 'sk', resolver: 'u', emptyOnly: true, update: true })

    expect(result.success && result.translatedData).toEqual({ id: 1, title: 'NADPIS' })
    expect(updates).toEqual([{ id: 1, title: 'NADPIS' }])
  })
})
