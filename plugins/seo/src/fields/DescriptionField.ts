import type { TextareaField } from 'payload'
import { seoText } from '../translations/text'

export type DescriptionFieldOptions = {
  readonly localized?: boolean
  readonly maxLength?: number
  readonly minLength?: number
}


export const DescriptionField = (options: DescriptionFieldOptions = {}): TextareaField => {
  return {
    name: 'description',
    type: 'textarea',
    label: seoText('metaDescriptionLabel'),
    admin: {
      description: seoText('metaDescriptionDescription'),
      components: {
        Field: {
          clientProps: {
            maxLength: options.maxLength,
            minLength: options.minLength
          },
          path: '@justanarthur/payload-plugin-seo/client#DescriptionFieldComponent'
        }
      }
    },
    localized: options.localized,
    maxLength: options.maxLength,
    minLength: options.minLength
  } as unknown as TextareaField
}
