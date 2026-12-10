import type { Field } from 'payload'
import { tabHasName } from 'payload/shared'

/**
 * whether a field or tab opts out of translation with `custom: { translator: { skip: true } }`.
 * `custom: { translatorSkip: true }` is the older, undocumented spelling and still counts
 */
export const isSkipped = (config: { custom?: unknown }): boolean => {
  const custom = config.custom
  if (!custom || typeof custom !== 'object') return false

  const { translator, translatorSkip } = custom as { translator?: unknown; translatorSkip?: unknown }
  if (translatorSkip) return true

  return Boolean(translator) && typeof translator === 'object' && (translator as { skip?: unknown }).skip === true
}

export type SkippedPath = (string | number)[]

/**
 * one skipped value: `holder[name]`, at `path` below the data the walk started from. `localized`
 * says whether the value belongs to one locale; a non-localized one is shared by every locale
 */
export type SkippedVisit = (holder: Record<string, unknown>, name: string, localized: boolean, path: SkippedPath) => void

const asObject = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined

const rowsOf = (value: unknown) => Array.isArray(value) ? value as unknown[] : []

/**
 * visits every skipped value in `data`, laid out by `fields`. a skipped container that is not
 * localized is opened, since only its localized values differ per locale: each of them is visited
 * on its own, and the shared values in it are visited as not localized
 */
export const visitSkipped = (
  fields: Field[],
  data: unknown,
  localizedParent: boolean,
  visit: SkippedVisit,
  skipped = false,
  path: SkippedPath = []
): void => {
  const holder = asObject(data)
  if (!holder) return

  for (const field of fields) {
    const skip = skipped || isSkipped(field)

    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const skipTab = skip || isSkipped(tab)
        if (!tabHasName(tab)) {
          visitSkipped(tab.fields, holder, localizedParent, visit, skipTab, path)
          continue
        }

        const localized = localizedParent || ('localized' in tab && Boolean(tab.localized))
        if (skipTab && localized) visit(holder, tab.name, true, path)
        else visitSkipped(tab.fields, holder[tab.name], localized, visit, skipTab, [...path, tab.name])
      }
      continue
    }

    if (!('name' in field) || !field.name) {
      if ('fields' in field) visitSkipped(field.fields, holder, localizedParent, visit, skip, path)
      continue
    }

    const { name } = field
    const localized = localizedParent || Boolean('localized' in field && field.localized)
    const isContainer = field.type === 'group' || field.type === 'array' || field.type === 'blocks'

    if (skip && (localized || !isContainer)) {
      visit(holder, name, localized, path)
      continue
    }

    const at = [...path, name]
    if (field.type === 'group') visitSkipped(field.fields, holder[name], localized, visit, skip, at)
    else if (field.type === 'array')
      rowsOf(holder[name]).forEach((row, index) => visitSkipped(field.fields, row, localized, visit, skip, [...at, index]))
    else if (field.type === 'blocks')
      rowsOf(holder[name]).forEach((row, index) => {
        const block = field.blocks.find((each) => each.slug === asObject(row)?.blockType)
        if (block) visitSkipped(block.fields, row, localized, visit, skip, [...at, index])
      })
  }
}

/** data cloned off the source keeps no skipped value of its own locale; values shared by every locale stay */
export const dropSkipped = (fields: Field[], data: unknown, localizedParent: boolean) =>
  visitSkipped(fields, data, localizedParent, (holder, name, localized) => {
    if (localized) delete holder[name]
  })

/** the value at `path` below `data`, or undefined when the path doesn't exist there */
export const valueAt = (data: unknown, path: SkippedPath): unknown =>
  path.reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string | number, unknown>)[key] : undefined, data)
