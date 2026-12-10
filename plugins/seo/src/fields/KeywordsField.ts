import type { TextField } from 'payload'
import { seoText } from '../translations/text'

export type KeywordsFieldOptions = {
  readonly localized?: boolean
}


export const KeywordsField = (options: KeywordsFieldOptions = {}): TextField => {
  return {
    name: 'keywords',
    type: 'text',
    label: seoText('metaKeywordsLabel'),
    admin: {
      description: seoText('metaKeywordsDescription')
    },
    localized: options.localized
  } as unknown as TextField
}
