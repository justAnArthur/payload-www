import type { CollectionSlug, Field, GlobalSlug } from 'payload'

import type { TranslateResolver } from './resolvers/types'
import type { TranslateMode } from './utils/translateMode'

export type TranslatorConfig = {
  
  collections: CollectionSlug[]
  
  disabled?: boolean
  
  globals: GlobalSlug[]
  
  resolvers: TranslateResolver[],

  /**
   * translate other locales when a document is published in the default locale (default true).
   * only gates the afterChange hook: the translate jobs stay registered while `review` is on,
   * so the review view's bulk translation works either way
   */
  autoTranslate?: boolean,

  /**
   * what a publish in the default locale does to the other locales.
   * `missing` (default) fills empty fields and keeps existing translations and slugs;
   * `all` re-translates every field.
   */
  autoTranslateMode?: TranslateMode,

  /** adds the /admin/translations review view, its endpoints and the status collection (default true) */
  review?: boolean,

  /** flag translated fields written in another locale's language (default true) */
  languageDetection?: boolean,

  /**
   * minutes a running translate job may go without progress before it counts as dead and is
   * cancelled (default 15). a running task refreshes its job every quarter of this and at least
   * once a minute, so a slow live job is never taken for a dead one
   */
  staleJobMinutes?: number,

  /**
   * groups of collections that share one url namespace, e.g. `[['pages', 'posts']]` when both live
   * at `/<slug>`. a translated slug is checked against every collection in its group, not only its
   * own. default: each collection is its own namespace
   */
  slugNamespaces?: CollectionSlug[][],

  
  _options?: {
    
    additionalTraverseRichText?: (args: {
      /** queues `siblingData[attribute]`; a field skipped with `custom.translator.skip` is ignored */
      onText: (siblingData: Record<string, unknown>, attribute?: string) => void
      root: Record<string, unknown>
      siblingData?: Record<string, unknown>
      /** the fields of a block or inline block node (`siblingData.fields`), as the lexical editor declares them */
      fields?: Field[]
    }) => void
  }
}
