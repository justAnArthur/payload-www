import { revalidatePlugin, type CollectionRevalidateConfig, type RevalidatePluginOptions } from '@pro-laico/payload-revalidate'
import { type CollectionConfig, flattenTopLevelFields, type Plugin } from 'payload'

// queryDocs tags this scope by default, so any real edit to a collection refreshes every listing of it
export const CONTENT_LIST = 'content'

// queryHomeDocs tags this scope: it busts when a document joins or leaves the collection or a slug
// changes, so pages that need the home page don't refresh on every content edit
export const SLUG_LIST = 'slugs'
export const SLUG_FIELD = 'slug'

export function revalidateWithContentLists(options: RevalidatePluginOptions): Plugin {
  // runs as a plugin so collections other plugins added are covered too
  return (config) => revalidatePlugin({
    ...options,
    collections: { ...options.collections, ...contentLists(config.collections ?? [], options.collections ?? {}) }
  })(config)
}

function contentLists(collections: CollectionConfig[], overrides: Partial<Record<string, CollectionRevalidateConfig | false>>) {
  return Object.fromEntries(collections.flatMap(({ slug, fields, custom }) => {
    const marker = custom?.revalidate
    const override = overrides[slug]
    if (override === false || (marker === false && override === undefined)) return []

    const names = flattenTopLevelFields(fields).map(({ name }) => name)
    const lists = {
      [CONTENT_LIST]: names,
      ...names.includes(SLUG_FIELD) ? { [SLUG_LIST]: [SLUG_FIELD] } : {},
      ...marker?.lists,
      ...override?.lists
    }
    return [[slug, { ...override, lists }]]
  }))
}
