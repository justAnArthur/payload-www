import type { CollectionConfig, Config, GlobalConfig, Plugin } from 'payload'
import openAIResolver from "@justanarthur/payload-plugin-translator/resolvers/openAI"
import { createPostsCollection, POSTS_SLUG } from "./collections/createPostsCollection"
import { createPagesCollection, PAGES_SLUG } from "./collections/createPagesCollection"
import { createFooterGlobal, FOOTER_SLUG } from "./collections/createFooterGlobal"
import { createHeaderGlobal, HEADER_SLUG } from "./collections/createHeaderGlobal"
import { seoPlugin } from '@justanarthur/payload-plugin-seo'
import { imageHashPlugin } from '@justanarthur/payload-imagehash-plugin'
import { translator } from '@justanarthur/payload-plugin-translator'
import { mcpPlugin, MCPPluginConfig } from '@payloadcms/plugin-mcp'
import type { RevalidatePluginOptions } from '@pro-laico/payload-revalidate'
import { SEOPluginConfig } from "@justanarthur/payload-plugin-seo/types"
import { BlurhashPluginOptions } from "@justanarthur/payload-imagehash-plugin/types"
import { TranslatorConfig } from "@justanarthur/payload-plugin-translator/types"
import { revalidateWithContentLists } from './revalidate/contentLists'

export type WWWConfigApi = {
  withWWWConfig: (config: WWWInputConfig) => Config
}

export type WWWInputConfig = Omit<Config, 'collections' | 'globals' | 'plugins'> & {
  collections: MergeOrOverride<CollectionConfig[]>
  globals: MergeOrOverride<GlobalConfig[]>
  plugins?: MergeOrOverride<Plugin[]>,
  defaultPluginsConfigs?: {
    seo?: MergeOrOverride<SEOPluginConfig>,
    imageHash?: MergeOrOverride<BlurhashPluginOptions>,
    translator?: MergeOrOverride<TranslatorConfig>,
    mcp?: MergeOrOverride<MCPPluginConfig>,
    revalidate?: false | MergeOrOverride<RevalidatePluginOptions>
  }
}

export function createWWWConfig(): WWWConfigApi {
  function withWWWConfig(input: WWWInputConfig) {
    const { defaultPluginsConfigs, ...config } = input
    const revalidate = defaultPluginsConfigs?.revalidate
    const blocks = config.blocks || []

    const collections = mergeOrOverride([
      createPagesCollection(blocks),
      createPostsCollection()
    ], config.collections)

    const globals = mergeOrOverride([
      createHeaderGlobal(),
      createFooterGlobal()
    ], config.globals)

    const openaiApiKey = process.env.OPENAI_API_KEY?.trim() ? process.env.OPENAI_API_KEY : undefined

    const defaultPlugins = [
        seoPlugin(mergeOrOverride({
          collections: [PAGES_SLUG, POSTS_SLUG],
          autoGenerate: {
            mode: 'onCreateOrUpdate',
            deriveFrom: 'allScalars'
          }
        }, defaultPluginsConfigs?.seo)),
        imageHashPlugin(mergeOrOverride({
          algorithm: 'lqip-modern'
        }, defaultPluginsConfigs?.imageHash)),
        translator(mergeOrOverride({
          collections: [PAGES_SLUG, POSTS_SLUG],
          globals: [HEADER_SLUG, FOOTER_SLUG],
          // without a key there is no resolver, and a translation run says so
          resolvers: openaiApiKey
            ? [openAIResolver({ apiKey: openaiApiKey, chunkLength: 31, model: 'gpt-5.4-mini' })]
            : []
        }, defaultPluginsConfigs?.translator)),
        mcpPlugin(mergeOrOverride<MCPPluginConfig>({
          collections: Object.fromEntries(
            collections.map(({ slug, admin }) => [slug, {
              enabled: { find: true, create: true, update: true, delete: true },
              description: typeof admin?.description === 'string' ? admin.description : undefined
            }])
          ),
          globals: Object.fromEntries(
            globals.map(({ slug, admin }) => [slug, {
              enabled: { find: true, update: true },
              description: typeof admin?.description === 'string' ? admin.description : undefined
            }])
          )
        }, defaultPluginsConfigs?.mcp))
      ] as Plugin[]
    const plugins = [
      ...mergeOrOverride(defaultPlugins, config.plugins),
      // pro-laico walks config.collections / config.globals to install
      // afterChange / afterDelete hooks, so it must be the LAST plugin —
      // host's plugins may add virtual collections or transform globals
      // that revalidatePlugin also needs to know about.
      revalidateWithContentLists(revalidate === false ? { enabled: false } : mergeOrOverride({}, revalidate))
    ]

    return ({
      ...config,
      collections,
      globals,
      plugins
    }) as Config
  }

  return { withWWWConfig }
}

type MergeOrOverride<T> = T | ((defaultValue: T) => T)

function mergeOrOverride<T>(defaultValue: T, overrideValue?: T | ((d: T) => T)): T {
  if (typeof overrideValue === 'function') return (overrideValue as (d: T) => T)(defaultValue)
  if (overrideValue !== undefined) return overrideValue
  return defaultValue
}
