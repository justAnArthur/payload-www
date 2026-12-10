import ObjectID from 'bson-objectid'
import type { Field } from 'payload'
import { tabHasName } from 'payload/shared'

import { dropSkipped, isSkipped, valueAt, visitSkipped } from './skipped'

import { hasText } from '../utils/hasText'
import { isEmpty } from '../utils/isEmpty'
import { isOpaqueText } from '../utils/isOpaqueText'
import { looksUntranslated } from '../utils/looksUntranslated'
import { richTextIsSet } from '../utils/richTextIsSet'
import { sanitizeSlug } from '../utils/sanitizeSlug'
import { traverseRichText } from './traverseRichText'
import type { TranslatableField, ValueToTranslate } from './types'

/** Append a named segment to a field path, handling the empty root. */
const joinPath = (base: string | undefined, segment: string) =>
  base ? `${base}.${segment}` : segment

type Row = Record<string, unknown> & { id?: string; blockType?: string; blockName?: string }

export type StoredTarget = { locale: string; sibling: Record<string, unknown> | undefined }

const asObject = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined

type TraverseArgs = {
  dataFrom: Record<string, unknown>
  emptyOnly?: boolean
  /**
   * with `emptyOnly`, also fill empty fields in rows the target locale already has, where they line
   * up with the source. the editor's "translate only empty fields" button sets it: the editor sees
   * the result before saving. a publish job leaves those rows alone, since an empty field there
   * may be the locale's choice
   */
  fillOwnRows?: boolean
  /** with `emptyOnly`, also replace targets that still hold the source copy */
  retranslateIdentical?: boolean
  /** with `retranslateIdentical`, also replace targets written in another language; the path enables cross-locale matching */
  isWrongLanguage?: (target: unknown, path?: string) => boolean
  fields: Field[]
  localizedParent?: boolean
  path?: string
  siblingDataFrom?: Record<string, unknown>
  siblingDataTranslated?: Record<string, unknown>
  translatedData: Record<string, unknown>
  valuesToTranslate: ValueToTranslate[]
  /** counts value copies that changed the target — a sync-only run must still persist */
  syncedValues: { count: number }
  /** called for every translatable field, whether or not it gets queued; used by the review view */
  onField?: (field: TranslatableField) => void
  /**
   * the target as the database holds it (`payload.db`, no afterRead): localized fields keyed by
   * locale and no default values filled in. it decides whether the target locale has a value;
   * `translatedData` comes from afterRead, which fills a field's `defaultValue` into a locale that
   * was never saved. `sibling` follows the walk. without it, `translatedData` decides
   */
  stored?: StoredTarget

  _options?: {
    additionalTraverseRichText?: Parameters<typeof traverseRichText>[0]['additionalTraverseRichText']
  }
}

/** a target value nobody set yet; `false`, `0` and any other stored value count as set */
const isUnset = (value: unknown) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

/**
 * rows for a localized array/blocks field the target locale has none of: fresh clones of the
 * source rows, so fields the traversal skips (empty rich text, empty text/json) still reach the
 * target payload and required-field validation passes. ids are new: a row id is unique across
 * locales, so a target row never shares its source row's id.
 */
const buildLocalizedRows = (from: Row[], isBlocks: boolean): Row[] =>
  from.map((row) => ({
    ...structuredClone(row),
    id: ObjectID().toHexString(),
    ...(isBlocks ? { blockType: row.blockType, blockName: row.blockName } : {})
  }))

/** target rows that line up with the source by position: same count and, for blocks, the same block type at each index */
const sameShape = (from: Row[], existing: Row[], isBlocks: boolean) =>
  existing.length === from.length &&
  (!isBlocks || existing.every((row, index) => row.blockType === from[index].blockType))

type SubFields = (args: { node: Record<string, unknown> }) => Field[] | null | undefined

/**
 * the fields of a node in a lexical rich text (a block, an inline block), as the editor declares
 * them: payload's sanitized lexical config maps a node type to its sub-field schema. slate and
 * editors without it have none
 */
const subFieldsOf = (field: unknown) => {
  const editor = (field as { editor?: { editorConfig?: { features?: { getSubFields?: unknown } } } }).editor
  const map = editor?.editorConfig?.features?.getSubFields
  if (!(map instanceof Map)) return undefined

  return (node: Record<string, unknown>): Field[] | undefined => {
    const getSubFields = typeof node.type === 'string' ? map.get(node.type) as SubFields | undefined : undefined
    return getSubFields?.({ node }) ?? undefined
  }
}

/** every node of a rich text tree */
const eachNode = (value: unknown, visit: (node: Record<string, unknown>) => void) => {
  if (Array.isArray(value)) return value.forEach((each) => eachNode(each, visit))
  if (!value || typeof value !== 'object') return

  const node = value as Record<string, unknown>
  visit(node)
  if ('root' in node) eachNode(node.root, visit)
  if (Array.isArray(node.children)) eachNode(node.children, visit)
}

/**
 * the skipped fields of the blocks in a rich text copied from the source. `guards` keeps their
 * text out of translation, `restore` puts back the target's own value: from its node with the same
 * block id, or nothing when it has none
 */
const skippedRichTextFields = (field: unknown, translated: unknown, target: unknown) => {
  const fieldsOfNode = subFieldsOf(field)
  const guards = new WeakMap<object, Set<string>>()
  // objects inside a skipped group, array or blocks value
  const inside = new WeakSet<object>()
  const isGuarded = (data: object, attribute: string) => inside.has(data) || Boolean(guards.get(data)?.has(attribute))
  const restores: (() => void)[] = []
  if (!fieldsOfNode) return { isGuarded, restore: () => {}, fieldsOf: undefined }

  const markInside = (value: unknown) => {
    if (!value || typeof value !== 'object') return
    inside.add(value)
    Object.values(value).forEach(markInside)
  }

  const targetBlocks = new Map<string, Record<string, unknown>>()
  eachNode(target, (node) => {
    const id = (node.fields as { id?: unknown } | undefined)?.id
    if (typeof id === 'string' && node.fields && typeof node.fields === 'object') targetBlocks.set(`${node.type}:${id}`, node.fields as Record<string, unknown>)
  })

  eachNode(translated, (node) => {
    const data = node.fields
    if (!data || typeof data !== 'object') return
    const fields = fieldsOfNode(node)
    if (!fields?.length) return

    const id = (data as { id?: unknown }).id
    const own = typeof id === 'string' ? targetBlocks.get(`${node.type}:${id}`) : undefined

    // a rich text belongs to one locale, so everything in it is localized
    visitSkipped(fields, data, true, (holder, name, _localized, path) => {
      const names = guards.get(holder) ?? new Set<string>()
      names.add(name)
      guards.set(holder, names)
      markInside(holder[name])

      restores.push(() => {
        const kept = valueAt(own, [...path, name])
        if (kept === undefined) delete holder[name]
        else holder[name] = structuredClone(kept)
      })
    })
  })

  return { isGuarded, restore: () => restores.forEach((each) => each()), fieldsOf: fieldsOfNode }
}

export const traverseFields = (args: TraverseArgs) => {
  const {
    dataFrom,
    emptyOnly,
    fillOwnRows,
    retranslateIdentical,
    isWrongLanguage,
    fields,
    localizedParent,
    path,
    translatedData,
    valuesToTranslate,
    syncedValues,
    onField,
    stored,
    _options
  } = args
  const { additionalTraverseRichText } = _options ?? {}
  const siblingDataFrom = args.siblingDataFrom ?? dataFrom
  const siblingDataTranslated = args.siblingDataTranslated ?? translatedData

  // the field's value in the target locale as stored; a localized field is keyed by locale there
  // unless a localized parent already is
  const storedValue = (field: { name: string; localized?: boolean }) => {
    const value = stored?.sibling?.[field.name]
    return field.localized && !localizedParent ? asObject(value)?.[stored?.locale ?? ''] : value
  }

  const storedChild = (value: unknown): StoredTarget | undefined =>
    stored ? { locale: stored.locale, sibling: asObject(value) } : undefined

  type IsSet = (value: unknown) => boolean
  const notUnset: IsSet = (value) => !isUnset(value)

  // whether the target locale holds a value; the stored document decides when there is one, since
  // afterRead fills a `defaultValue` into a locale that was never saved
  const hasTarget = (field: { name: string; localized?: boolean }, isSet: IsSet = notUnset) =>
    isSet(stored ? storedValue(field) : siblingDataTranslated[field.name])

  // the target's value as afterRead shows it, or undefined when the target locale holds none. the
  // stored value only decides set or unset: it may carry what afterRead hides (read access, `hidden`)
  const targetOf = (field: { name: string; localized?: boolean }, isSet: IsSet = notUnset) =>
    hasTarget(field, isSet) ? siblingDataTranslated[field.name] : undefined

  // a value the target holds that afterRead hides from this read: never reported, never written
  const isHidden = (field: { name: string; localized?: boolean }, isSet: IsSet = notUnset) =>
    hasTarget(field, isSet) && siblingDataTranslated[field.name] === undefined

  // in fill-only modes a target is kept unless it is empty, or still the source copy when asked
  const keepsTarget = (source: unknown, target: unknown, path: string | undefined, targetSet: boolean) =>
    Boolean(emptyOnly) && targetSet &&
    !(retranslateIdentical && (looksUntranslated(source, target) || Boolean(isWrongLanguage?.(target, path))))

  const recurse = (overrides: Partial<TraverseArgs> & Pick<TraverseArgs, 'fields'>) =>
    traverseFields({ ...args, siblingDataFrom, siblingDataTranslated, ...overrides })

  for (const field of fields) {
    // a skipped field is the target locale's own value (an id, an email, a url): no mode
    // translates or copies it, and the review view never sees it
    if (isSkipped(field)) continue

    switch (field.type) {
      case 'tabs':
        for (const tab of field.tabs) {
          if (isSkipped(tab)) continue

          const hasName = tabHasName(tab)

          const tabDataFrom = hasName
            ? (siblingDataFrom[tab.name] as Record<string, unknown>)
            : siblingDataFrom

          // an empty tab must not end the walk for the tabs and fields after it
          if (!tabDataFrom) continue

          let tabDataTranslated: Record<string, unknown>

          if (hasName) {
            if (!siblingDataTranslated[tab.name])
              siblingDataTranslated[tab.name] = {}

            tabDataTranslated = siblingDataTranslated[tab.name] as Record<string, unknown>
          } else {
            tabDataTranslated = siblingDataTranslated
          }

          recurse({
            fields: tab.fields,
            localizedParent: localizedParent || ('localized' in tab && Boolean(tab.localized)),
            path: hasName ? joinPath(path, tab.name) : path,
            siblingDataFrom: tabDataFrom,
            siblingDataTranslated: tabDataTranslated,
            stored: hasName ? storedChild(storedValue({ name: tab.name, localized: 'localized' in tab && Boolean(tab.localized) })) : stored
          })
        }

        break

      case 'group': {
        // unnamed groups only lay fields out; their data lives on the same level
        if (!('name' in field) || !field.name) {
          recurse({ fields: field.fields })
          break
        }

        const groupDataFrom = siblingDataFrom[field.name] as Record<string, unknown>

        if (!groupDataFrom) break

        if (!siblingDataTranslated[field.name])
          siblingDataTranslated[field.name] = {}

        recurse({
          fields: field.fields,
          localizedParent: localizedParent || Boolean(field.localized),
          path: joinPath(path, field.name),
          siblingDataFrom: groupDataFrom,
          siblingDataTranslated: siblingDataTranslated[field.name] as Record<string, unknown>,
          stored: storedChild(storedValue(field))
        })

        break
      }

      case 'array':
      case 'blocks': {
        const isBlocks = field.type === 'blocks'
        const rowsFrom = siblingDataFrom[field.name] as Row[]

        if (isEmpty(rowsFrom) || !Array.isArray(rowsFrom)) break

        const current = Array.isArray(siblingDataTranslated[field.name])
          ? (siblingDataTranslated[field.name] as Row[])
          : []
        const kept = stored ? storedValue(field) : current
        const storedRows = Array.isArray(kept) ? kept as Row[] : []

        const localized = Boolean(field.localized || localizedParent)

        // walks each source row against the target row at the same index
        const walk = (rows: Row[], rowsStored: Row[] | undefined, overrides: Partial<TraverseArgs> = {}) =>
          rowsFrom.forEach((rowFrom, index) => {
            const row = rows[index]
            if (!row) return

            const block = isBlocks ? field.blocks.find((each) => each.slug === rowFrom.blockType) : undefined
            if (isBlocks && (!block || row.blockType !== rowFrom.blockType)) return

            recurse({
              fields: block ? block.fields : (field as { fields: Field[] }).fields,
              localizedParent: localized,
              path: `${joinPath(path, field.name)}[${index}]${block ? `(${rowFrom.blockType})` : ''}`,
              siblingDataFrom: rowFrom,
              siblingDataTranslated: row,
              stored: storedChild(rowsStored?.[index]),
              ...overrides
            })
          })

        // a non-localized array shares its rows with every locale; only localized leaves inside differ
        if (!localized) {
          const rows = current.length ? current : structuredClone(rowsFrom)
          // rows copied from the source: a skipped localized value in them is the source's. the
          // shared values are every locale's, so they stay
          if (!current.length) dropSkipped([field], { [field.name]: rows }, false)
          walk(rows, storedRows)
          siblingDataTranslated[field.name] = rows
          break
        }

        // the target locale has no rows yet: build them from the source. every text in them is
        // the source copy, so it is translated whatever the mode
        if (storedRows.length === 0) {
          const rows = buildLocalizedRows(rowsFrom, isBlocks)
          // a skipped value in rows copied from the source is the source's: the new rows go without it
          dropSkipped([field], { [field.name]: rows }, true)
          syncedValues.count++
          walk(rows, undefined, { emptyOnly: false, retranslateIdentical: false })
          siblingDataTranslated[field.name] = rows
          break
        }

        // the target locale has its own rows. no mode adds, drops or reorders them: rows carry no
        // link to their source row, so a row the locale added on purpose (an extra nav or legal link,
        // its own office) can't be told apart from an out-of-date one. for the same reason a field
        // left empty in such a row may be the locale's choice, or belong to a different row that
        // only sits at the same index: `missing`, which only fills what the target lacks, leaves
        // the whole field alone, unless `fillOwnRows` says an editor is looking at the result.
        // `untranslated` and `all` walk rows that line up with the source by position and block
        // type and change their text by mode. anything else is left alone, and not reported to the
        // review view either, since no job would change it
        if (emptyOnly && !retranslateIdentical && !fillOwnRows) break
        if (sameShape(rowsFrom, storedRows, isBlocks) && sameShape(rowsFrom, current, isBlocks))
          walk(current, stored ? storedRows : undefined)

        break
      }

      case 'collapsible':
      case 'row':
        recurse({ fields: field.fields })
        break

      case 'date':
      case 'checkbox':
      case 'code':
      case 'email':
      case 'number':
      case 'point':
      case 'radio':
      case 'relationship':
      case 'select':
      case 'upload': {
        const value = siblingDataFrom[field.name]
        const current = siblingDataTranslated[field.name]

        // a localized value the target already holds is that locale's own choice: no mode copies
        // over it. a non-localized value is shared by every locale, so copying it changes nothing
        if ((field.localized || localizedParent) && hasTarget(field)) break
        if (isUnset(value)) break

        if (JSON.stringify(current) !== JSON.stringify(value)) syncedValues.count++
        siblingDataTranslated[field.name] = value
        break
      }

      case 'json': {
        if (!(field.localized || localizedParent)) break

        const jsonDataFrom = siblingDataFrom[field.name]
        if (isEmpty(jsonDataFrom)) break

        const jsonPath = joinPath(path, field.name)
        const jsonSet: IsSet = (value) => !isEmpty(value)
        if (isHidden(field, jsonSet)) break
        const current = targetOf(field, jsonSet)
        const currentIsObject = Boolean(current) && typeof current === 'object'

        // every mode keeps the keys only the target has; strings follow the mode, other values fill gaps
        const jsonDataTranslated = currentIsObject
          ? structuredClone(current) as Record<string, unknown>
          : structuredClone(jsonDataFrom) as Record<string, unknown>

        siblingDataTranslated[field.name] = jsonDataTranslated

        const traverseObject = (source: unknown, target: Record<string, unknown>, target0: unknown, objPath: string) => {
          if (!source || typeof source !== 'object') return

          for (const key of Object.keys(source)) {
            const value = (source as Record<string, unknown>)[key]
            const previous = target0 && typeof target0 === 'object' ? (target0 as Record<string, unknown>)[key] : undefined
            const keyPath = joinPath(objPath, key)

            if (typeof value === 'string') {
              onField?.({ path: keyPath, type: 'json', source: value, target: previous })

              if (!value.trim()) continue
              if (keepsTarget(value, previous, keyPath, hasText(previous))) continue

              if (isOpaqueText(value)) {
                if (!hasText(previous)) target[key] = value
                continue
              }

              target[key] = value

              valuesToTranslate.push({
                onTranslate: (translated) => {
                  target[key] = translated
                },
                value,
                path: keyPath
              })
            } else if (value && typeof value === 'object') {
              if (!target[key] || typeof target[key] !== 'object')
                target[key] = Array.isArray(value) ? [] : {}

              traverseObject(value, target[key] as Record<string, unknown>, previous, keyPath)
            } else if (!(key in target)) {
              target[key] = value
            }
          }
        }

        traverseObject(jsonDataFrom, jsonDataTranslated, currentIsObject ? current : undefined, jsonPath)
        break
      }

      case 'text':
      case 'textarea': {
        if (!(field.localized || localizedParent)) break
        if (field.name === 'blockName' || field.name === 'id') break

        const value = siblingDataFrom[field.name]
        const isSlug = field.name === 'slug'
        // a stored '' is a slug (the index), not an empty field
        const textSet: IsSet = isSlug ? (each) => typeof each === 'string' : hasText
        if (isHidden(field, textSet)) break
        const current = targetOf(field, textSet)
        const fieldPath = joinPath(path, field.name)

        onField?.({ path: fieldPath, type: isSlug ? 'slug' : 'text', source: value, target: current })

        // an existing slug is a live url, and '' is the index: never re-translate either
        const hasSlug = typeof current === 'string'

        // the source is the index, so its translation is the target locale's index. without
        // this the target keeps no slug and the required slug fails validation on every run
        if (isSlug && value === '') {
          if (!hasSlug) {
            siblingDataTranslated[field.name] = ''
            syncedValues.count++
          }
          break
        }

        if (typeof value !== 'string' || !value.trim()) break

        if (isSlug ? hasSlug : keepsTarget(value, current, fieldPath, current !== undefined)) break

        // urls, emails and other opaque values are copied, not translated, and only into an empty target
        if (isOpaqueText(value)) {
          if (current === undefined) siblingDataTranslated[field.name] = value
          break
        }

        if (isSlug) {
          // `_` nests pages; each segment is translated as words and re-slugged
          const segments = value.split('_')

          segments.forEach((segment, index) => {
            valuesToTranslate.push({
              onTranslate: (translated: string) => {
                segments[index] = sanitizeSlug(translated) || segment
                siblingDataTranslated[field.name] = segments.join('_')
              },
              value: segment.replace(/-/g, ' '),
              path: `${fieldPath}#${index}`
            })
          })
          break
        }

        valuesToTranslate.push({
          onTranslate: (translated: string) => {
            siblingDataTranslated[field.name] = translated
          },
          value,
          path: fieldPath
        })
        break
      }

      case 'richText': {
        if (!(field.localized || localizedParent)) break

        const richTextDataFrom = siblingDataFrom[field.name]
        // any content counts as set: a target holding only an image or a block is not empty
        if (isHidden(field, richTextIsSet)) break
        const current = targetOf(field, richTextIsSet)
        const richTextPath = joinPath(path, field.name)

        onField?.({ path: richTextPath, type: 'richText', source: richTextDataFrom, target: current })

        if (!richTextDataFrom) break

        if (!richTextIsSet(richTextDataFrom)) {
          // carry the empty structure over: a missing required richText fails validation
          if (siblingDataTranslated[field.name] === undefined)
            siblingDataTranslated[field.name] = structuredClone(richTextDataFrom)
          break
        }
        if (keepsTarget(richTextDataFrom, current, richTextPath, current !== undefined)) break

        const isSlate = Array.isArray(richTextDataFrom)
        const isLexical = typeof richTextDataFrom === 'object' && 'root' in richTextDataFrom

        if (!isSlate && !isLexical) break

        // work on a copy; the source document must stay untouched
        const richTextTranslated = structuredClone(richTextDataFrom) as Record<string, unknown> | unknown[]
        const previous = siblingDataTranslated[field.name]
        siblingDataTranslated[field.name] = richTextTranslated

        let richTextNodeIndex = 0

        // skipped fields of blocks in the rich text came with the copy of the source: none is
        // translated, and each goes back to the target's own value after the walk
        const skippedInBlocks = skippedRichTextFields(field, richTextTranslated, current)

        const onText = (siblingData: Record<string, unknown>, attribute = 'text') => {
          if (skippedInBlocks.isGuarded(siblingData, attribute)) return
          valuesToTranslate.push({
            onTranslate: (translated: string) => {
              siblingData[attribute] = translated
            },
            value: siblingData[attribute],
            path: `${richTextPath}#${richTextNodeIndex++}`
          })
        }

        const roots = isLexical
          ? [(richTextTranslated as Record<string, unknown>).root]
          : (richTextTranslated as unknown[])

        const queuedBefore = valuesToTranslate.length
        for (const root of roots) {
          if (root && typeof root === 'object')
            traverseRichText({ onText, root: root as Record<string, unknown>, additionalTraverseRichText, fieldsOf: skippedInBlocks.fieldsOf })
        }
        skippedInBlocks.restore()

        // nothing to translate (only images or blocks without text): a copy of content, which like
        // any non-text value only fills an empty target, and must still be persisted
        if (valuesToTranslate.length === queuedBefore) {
          if (current === undefined) syncedValues.count++
          else siblingDataTranslated[field.name] = previous
        }

        break
      }

      default:
        break
    }
  }
}
