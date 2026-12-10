import type { TFunction } from '@payloadcms/translations'
import type { LabelFunction } from 'payload'

import type { en } from './en'
import { translations } from './index'

export type PluginSEOKey = keyof (typeof en)['plugin-seo']

/**
 * A field `label` / `admin.description` that follows the admin language.
 * Payload types `t` for its own keys only; the plugin's keys are merged into the same i18n config.
 */
export const seoText =
  (key: PluginSEOKey): LabelFunction =>
  ({ t }) =>
    (t as TFunction<string>)(`plugin-seo:${key}`)

/**
 * The same text as a `{ [language]: text }` record, for the one place Payload calls no function:
 * a global's `admin.description` (it reaches the client config unresolved, up to Payload 3.92).
 * Payload picks the admin language, then the fallback language.
 */
export const seoTextByLanguage = (key: PluginSEOKey): Record<string, string> =>
  Object.fromEntries(
    Object.entries(translations).flatMap(([language, texts]) => {
      const text = (texts['plugin-seo'] as Record<string, unknown>)[key]
      return typeof text === 'string' ? [[language, text]] : []
    })
  )
