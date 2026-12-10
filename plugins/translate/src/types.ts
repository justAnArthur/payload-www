import type { CollectionSlug, GlobalSlug } from 'payload'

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

  
  _options?: {
    
    additionalTraverseRichText?: (args: {
      onText: (siblingData: Record<string, unknown>, attribute?: string) => void
      root: Record<string, unknown>
      siblingData?: Record<string, unknown>
    }) => void
  }
}
