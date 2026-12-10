import { describe, expect, it } from 'bun:test'
import type { Field } from 'payload'

import { traverseFields } from '../src/translate/traverseFields'
import type { TranslatableField, ValueToTranslate } from '../src/translate/types'
import { type TranslateMode, translateModeArgs } from '../src/utils/translateMode'

const MODES: TranslateMode[] = ['missing', 'untranslated', 'all']

const run = (mode: TranslateMode, fields: Field[], dataFrom: Record<string, unknown>, translatedData: Record<string, unknown>) => {
  const values: ValueToTranslate[] = []
  const syncedValues = { count: 0 }
  traverseFields({ ...translateModeArgs(mode), dataFrom, fields, translatedData, valuesToTranslate: values, syncedValues })
  // a resolver that marks what it translated
  values.forEach((each) => each.onTranslate(`T(${each.value})`))
  return { values, syncedValues }
}

/** localized non-text fields with a source value and a different value the target already set */
const valueFields: { field: Record<string, unknown>; source: unknown; target: unknown }[] = [
  { field: { type: 'select', options: ['a', 'b'] }, source: 'a', target: 'b' },
  { field: { type: 'select', hasMany: true, options: ['a', 'b'] }, source: ['a'], target: ['b'] },
  { field: { type: 'radio', options: ['a', 'b'] }, source: 'a', target: 'b' },
  { field: { type: 'checkbox' }, source: true, target: false },
  { field: { type: 'email' }, source: 'info@example.com', target: 'info@example.sk' },
  { field: { type: 'number' }, source: 1, target: 0 },
  { field: { type: 'date' }, source: '2026-01-01T00:00:00.000Z', target: '2026-02-01T00:00:00.000Z' },
  { field: { type: 'code' }, source: 'en()', target: 'sk()' },
  { field: { type: 'point' }, source: [1, 2], target: [3, 4] },
  { field: { type: 'upload', relationTo: 'media' }, source: 1, target: 2 },
  { field: { type: 'relationship', relationTo: 'pages' }, source: 1, target: 2 },
  { field: { type: 'relationship', relationTo: ['pages'] }, source: { relationTo: 'pages', value: 1 }, target: { relationTo: 'pages', value: 2 } },
  { field: { type: 'relationship', relationTo: 'pages', hasMany: true }, source: [1, 2], target: [3] }
]

const label = ({ field }: (typeof valueFields)[number]) =>
  `${field.type}${field.hasMany ? ' hasMany' : ''}${Array.isArray(field.relationTo) ? ' polymorphic' : ''}`

describe('a value the target locale already holds', () => {
  for (const mode of MODES) {
    for (const each of valueFields) {
      it(`keeps a localized ${label(each)} in ${mode} mode`, () => {
        const fields = [{ name: 'value', localized: true, ...each.field }] as unknown as Field[]
        const target: Record<string, unknown> = { value: structuredClone(each.target) }

        const { syncedValues } = run(mode, fields, { value: each.source }, target)

        expect(target.value).toEqual(each.target)
        expect(syncedValues.count).toBe(0)
      })

      it(`fills an empty localized ${label(each)} in ${mode} mode`, () => {
        const fields = [{ name: 'value', localized: true, ...each.field }] as unknown as Field[]

        for (const empty of [undefined, null, ...(Array.isArray(each.source) ? [[]] : [])]) {
          const target: Record<string, unknown> = { value: empty }
          const { syncedValues } = run(mode, fields, { value: each.source }, target)

          expect(target.value).toEqual(each.source)
          expect(syncedValues.count).toBe(1)
        }
      })
    }

    it(`keeps localized values inside a localized group in ${mode} mode`, () => {
      const fields = [{
        name: 'contact', type: 'group', localized: true,
        fields: [{ name: 'email', type: 'email' }, { name: 'office', type: 'relationship', relationTo: 'offices' }]
      }] as unknown as Field[]
      const target = { contact: { email: 'praha@example.cz', office: 7 } }

      run(mode, fields, { contact: { email: 'bratislava@example.sk', office: 3 } }, target)

      expect(target.contact).toEqual({ email: 'praha@example.cz', office: 7 })
    })

    it(`keeps a url the target holds in a localized text field in ${mode} mode`, () => {
      const fields = [{ name: 'booking', type: 'text', localized: true }] as Field[]
      const target = { booking: 'https://cal.com/cz' }

      expect(run(mode, fields, { booking: 'https://cal.com/sk' }, target).values).toHaveLength(0)
      expect(target.booking).toBe('https://cal.com/cz')
    })

    it(`keeps a slug the target holds in ${mode} mode`, () => {
      const fields = [{ name: 'slug', type: 'text', localized: true }] as Field[]
      const target = { slug: 'o-nas' }

      expect(run(mode, fields, { slug: 'about-us' }, target).values).toHaveLength(0)
      expect(target.slug).toBe('o-nas')
    })

    it(`keeps json keys only the target has, and its non-text values, in ${mode} mode`, () => {
      const fields = [{ name: 'settings', type: 'json', localized: true }] as Field[]
      const target = { settings: { title: 'Nadpis', columns: 3, local: 'only-cs' } }

      run(mode, fields, { settings: { title: 'Title', columns: 2 } }, target)

      expect(target.settings.columns).toBe(3)
      expect(target.settings.local).toBe('only-cs')
    })
  }

  it('still copies a non-localized value, which every locale shares', () => {
    const fields = [{ name: 'kind', type: 'select', options: ['a', 'b'] }] as unknown as Field[]
    const target: Record<string, unknown> = { kind: 'b' }

    run('missing', fields, { kind: 'a' }, target)

    expect(target.kind).toBe('a')
  })

  it('re-translates set text by design in all mode, and keeps it in missing mode', () => {
    const fields = [{ name: 'title', type: 'text', localized: true }] as Field[]

    const missing = { title: 'Vlastný nadpis' }
    run('missing', fields, { title: 'Our title' }, missing)
    expect(missing.title).toBe('Vlastný nadpis')

    const all = { title: 'Vlastný nadpis' }
    run('all', fields, { title: 'Our title' }, all)
    expect(all.title).toBe('T(Our title)')
  })
})

const navFields = [{
  name: 'nav', type: 'array', localized: true,
  fields: [
    { name: 'label', type: 'text' },
    { name: 'page', type: 'relationship', relationTo: 'pages' }
  ]
}] as unknown as Field[]

const layoutFields = [{
  name: 'layout', type: 'blocks', localized: true,
  blocks: [
    { slug: 'hero', fields: [{ name: 'title', type: 'text' }, { name: 'image', type: 'upload', relationTo: 'media' }] },
    { slug: 'offices', fields: [{ name: 'heading', type: 'text' }] }
  ]
}] as unknown as Field[]

describe('a localized array or blocks field the target locale already has rows in', () => {
  for (const mode of MODES) {
    it(`keeps target-only array rows in ${mode} mode`, () => {
      const target = {
        nav: [
          { id: 'cs1', label: 'Domů', page: 1 },
          { id: 'cs2', label: 'Kariéra', page: 9 },
          { id: 'cs3', label: 'Kontakt', page: 3 }
        ]
      }
      const before = structuredClone(target)

      const { values, syncedValues } = run(mode, navFields, { nav: [{ id: 'en1', label: 'Home', page: 1 }, { id: 'en2', label: 'Contact', page: 3 }] }, target)

      expect(target).toEqual(before)
      expect(values).toHaveLength(0)
      expect(syncedValues.count).toBe(0)
    })

    it(`keeps target-only block rows in ${mode} mode`, () => {
      const target = {
        layout: [
          { id: 'cs1', blockType: 'hero', title: 'Vítejte', image: 5 },
          { id: 'cs2', blockType: 'offices', heading: 'Pobočky v Česku' }
        ]
      }
      const before = structuredClone(target)

      run(mode, layoutFields, { layout: [{ id: 'en1', blockType: 'hero', title: 'Welcome', image: 4 }] }, target)

      expect(target).toEqual(before)
    })

    it(`keeps block rows whose types differ from the source at the same index in ${mode} mode`, () => {
      const target = { layout: [{ id: 'cs1', blockType: 'offices', heading: 'Pobočky' }] }
      const before = structuredClone(target)

      run(mode, layoutFields, { layout: [{ id: 'en1', blockType: 'hero', title: 'Welcome' }] }, target)

      expect(target).toEqual(before)
    })

    it(`builds rows from the source when the target has none, in ${mode} mode`, () => {
      const target: Record<string, unknown> = {}

      const { syncedValues } = run(mode, layoutFields, { layout: [{ id: 'en1', blockType: 'hero', blockName: 'Top', title: 'Welcome', image: 4 }] }, target)

      const [row] = target.layout as Record<string, unknown>[]
      expect(row).toMatchObject({ blockType: 'hero', blockName: 'Top', title: 'T(Welcome)', image: 4 })
      expect(row.id).not.toBe('en1')
      expect(syncedValues.count).toBe(1)
    })
  }

  it('leaves rows that line up alone in missing mode, their empty fields included', () => {
    const target = { layout: [{ id: 'cs1', blockType: 'hero', title: '', image: null }, { id: 'cs2', blockType: 'offices', heading: 'Pobočky' }] }
    const before = structuredClone(target)

    const { values, syncedValues } = run('missing', layoutFields, {
      layout: [{ id: 'en1', blockType: 'hero', title: 'Welcome', image: 4 }, { id: 'en2', blockType: 'offices', heading: 'Offices' }]
    }, target)

    expect(values).toHaveLength(0)
    expect(syncedValues.count).toBe(0)
    expect(target).toEqual(before)
  })

  it("fills empty leaves in rows that line up for the editor's empty-fields button, and keeps set values", () => {
    const target = { layout: [{ id: 'cs1', blockType: 'hero', title: '', image: 5 }, { id: 'cs2', blockType: 'offices', heading: 'Pobočky' }] }
    const values: ValueToTranslate[] = []
    traverseFields({
      ...translateModeArgs('missing'),
      fillOwnRows: true,
      dataFrom: { layout: [{ id: 'en1', blockType: 'hero', title: 'Welcome', image: 4 }, { id: 'en2', blockType: 'offices', heading: 'Offices' }] },
      fields: layoutFields,
      translatedData: target,
      valuesToTranslate: values,
      syncedValues: { count: 0 }
    })
    values.forEach((each) => each.onTranslate(`T(${each.value})`))

    expect(target.layout).toEqual([
      { id: 'cs1', blockType: 'hero', title: 'T(Welcome)', image: 5 },
      { id: 'cs2', blockType: 'offices', heading: 'Pobočky' }
    ])
  })

  it('fills empty leaves and keeps set values in rows that line up, in untranslated and all mode', () => {
    for (const mode of ['untranslated', 'all'] as const) {
      const target = { layout: [{ id: 'cs1', blockType: 'hero', title: '', image: 5 }] }

      run(mode, layoutFields, { layout: [{ id: 'en1', blockType: 'hero', title: 'Welcome', image: 4 }] }, target)

      expect(target.layout).toEqual([{ id: 'cs1', blockType: 'hero', title: 'T(Welcome)', image: 5 }])
    }
  })

  it('reports exactly the fields a job could fill: rows that line up, nothing from rows that do not', () => {
    const report = (translatedData: Record<string, unknown>) => {
      const seen: TranslatableField[] = []
      traverseFields({
        dataFrom: { layout: [{ blockType: 'hero', title: 'Welcome' }, { blockType: 'offices', heading: 'Our offices' }] },
        translatedData,
        fields: layoutFields,
        valuesToTranslate: [],
        syncedValues: { count: 0 },
        onField: (field) => seen.push(field)
      })
      return seen.map(({ path, target }) => [path, target])
    }

    expect(report({ layout: [{ id: 'cs1', blockType: 'hero', title: 'Vítejte' }, { id: 'cs2', blockType: 'offices' }] })).toEqual([
      ['layout[0](hero).title', 'Vítejte'],
      ['layout[1](offices).heading', undefined]
    ])
    expect(report({ layout: [{ id: 'cs1', blockType: 'hero', title: 'Vítejte' }] })).toEqual([])
  })
})

describe('rich text that holds no text', () => {
  const fields = [{ name: 'content', type: 'richText', localized: true }] as Field[]
  const image = { root: { type: 'root', children: [{ type: 'upload', relationTo: 'media', value: 7 }] } }
  const text = { root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Hello there' }] }] } }

  it('keeps a target holding only an image in missing and untranslated mode', () => {
    for (const mode of ['missing', 'untranslated'] as const) {
      const target = { content: structuredClone(image) }
      expect(run(mode, fields, { content: text }, target).values).toHaveLength(0)
      expect(target.content).toEqual(image)
    }
  })

  it('copies an image-only source into an empty target, and never over a set one', () => {
    const empty: Record<string, unknown> = { content: { root: { type: 'root', children: [{ type: 'paragraph', children: [] }] } } }
    expect(run('missing', fields, { content: image }, empty).syncedValues.count).toBe(1)
    expect(empty.content).toEqual(image)

    for (const mode of MODES) {
      const target = { content: structuredClone(text) }
      run(mode, fields, { content: image }, target)
      expect(target.content).toEqual(text)
    }
  })
})
