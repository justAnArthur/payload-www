import type { SanitizedConfig } from 'payload'

import type { SiteEntity, SiteInfo } from './types'

/** Payload label shapes: a string, a per-language map, or a function of `t`. */
export type LabelTranslator = (label: unknown, fallback: string) => string

type AnyField = {
  type?: string
  name?: string
  fields?: AnyField[]
  tabs?: AnyField[]
}

type EntityConfig = {
  slug: string
  fields?: AnyField[]
  admin?: { group?: unknown; hidden?: unknown }
  versions?: unknown
  upload?: unknown
  labels?: { plural?: unknown }
  label?: unknown
}

type TranslatorCustom = {
  collections?: string[]
  globals?: string[]
  autoTranslate?: boolean
  autoTranslateMode?: 'missing' | 'untranslated' | 'all'
  review?: boolean
  disabled?: boolean
}

// rows, collapsibles and tabs only lay fields out, so a `meta` inside them is still top-level data;
// a named group is a nested object and is not searched
const hasMetaField = (fields: AnyField[] = [], inTabs = false): boolean =>
  fields.some((field) =>
    field.name === 'meta' ||
    ((inTabs || !field.name) && (hasMetaField(field.fields) || hasMetaField(field.tabs, true)))
  )

const hasDrafts = (versions: unknown) =>
  typeof versions === 'object' && versions !== null && Boolean((versions as { drafts?: unknown }).drafts)

const humanize = (slug: string) => {
  const words = slug.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * What the "Your website" chapter shows, read from the sanitized config.
 *
 * Hidden entities (`admin.hidden: true`) and Payload's internal ones (`payload-*`) are left out.
 * `admin.hidden` given as a function depends on the user, so it is evaluated by the caller through
 * `isHidden`; without one such entities are listed.
 */
export const readSiteInfo = (
  config: Pick<SanitizedConfig, 'collections' | 'globals' | 'localization' | 'custom' | 'admin'>,
  translate: LabelTranslator,
  isHidden: (hidden: unknown) => boolean = (hidden) => hidden === true
): SiteInfo => {
  const translator = (config.custom?.translator ?? undefined) as TranslatorCustom | undefined
  const translatorEnabled = Boolean(translator && !translator.disabled)
  const translatedCollections = new Set(translatorEnabled ? translator?.collections ?? [] : [])
  const translatedGlobals = new Set(translatorEnabled ? translator?.globals ?? [] : [])

  const visible = (entity: EntityConfig) =>
    !entity.slug.startsWith('payload-') && !isHidden(entity.admin?.hidden)

  const toEntity = (entity: EntityConfig, label: unknown, translated: Set<string>): SiteEntity => {
    const group = entity.admin?.group
    return {
      slug: entity.slug,
      label: translate(label, humanize(entity.slug)),
      ...(group ? { group: translate(group, '') } : {}),
      drafts: hasDrafts(entity.versions),
      translated: translated.has(entity.slug),
      seo: hasMetaField(entity.fields),
      upload: Boolean(entity.upload)
    }
  }

  const collections = ((config.collections ?? []) as unknown as EntityConfig[])
    .filter(visible)
    .map((collection) => toEntity(collection, collection.labels?.plural, translatedCollections))

  const globals = ((config.globals ?? []) as unknown as EntityConfig[])
    .filter(visible)
    .map((global) => toEntity(global, global.label, translatedGlobals))

  const localization = config.localization || undefined
  const locales = localization
    ? localization.locales.map((locale) => ({
        code: locale.code,
        label: translate(locale.label, locale.code.toUpperCase())
      }))
    : []

  const allSlugs = new Set(((config.collections ?? []) as unknown as EntityConfig[]).map(({ slug }) => slug))

  return {
    collections,
    globals,
    locales,
    ...(localization ? { defaultLocale: localization.defaultLocale } : {}),
    translator: {
      // the translator returns the config untouched with fewer than two locales
      enabled: translatorEnabled && locales.length > 1,
      autoTranslate: translatorEnabled && (translator?.autoTranslate ?? true),
      mode: translator?.autoTranslateMode ?? 'missing',
      review: translatorEnabled && (translator?.review ?? true)
    },
    ...(config.admin?.user ? { userCollection: config.admin.user } : {}),
    forms: allSlugs.has('forms'),
    formSubmissions: allSlugs.has('form-submissions')
  }
}
