import type { Field, TextField, UploadField } from 'payload'
import { seoText } from '../translations/text'

export type ImageFieldOptions = {
  
  readonly relationTo?: string
  readonly localized?: boolean
}


export const ImageField = (options: ImageFieldOptions = {}): Field => {
  const { localized, relationTo } = options

  if (relationTo) {
    return {
      name: 'image',
      type: 'upload',
      relationTo,
      label: seoText('metaImageLabel'),
      admin: {
        description: seoText('metaImageDescription')
      },
      localized
    } as unknown as UploadField
  }

  return {
    name: 'image',
    type: 'text',
    label: seoText('metaImageUrlLabel'),
    admin: {
      description: seoText('metaImageUrlDescription')
    },
    localized
  } as unknown as TextField
}
