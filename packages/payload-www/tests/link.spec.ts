import { describe, expect, it } from 'vitest'
import type { Field, GroupField } from 'payload'

import { link } from '../src/collections/fields/link'

const leaves = (fields: Field[]): Field[] => fields.flatMap((field) => 'fields' in field && field.type !== 'group' ? leaves(field.fields) : [field])
const urlOf = (field: Field) => leaves((field as GroupField).fields).find((each) => 'name' in each && each.name === 'url')

describe('link()', () => {
  it('leaves the custom URL translatable by default', () => {
    expect(urlOf(link())?.custom).toBeUndefined()
  })

  it('keeps the custom URL out of translation with skipUrlTranslation', () => {
    expect(urlOf(link({ skipUrlTranslation: true }))?.custom).toEqual({ translator: { skip: true } })
    expect(urlOf(link({ skipUrlTranslation: true, disableLabel: true }))?.custom).toEqual({ translator: { skip: true } })
  })
})
