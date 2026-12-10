import type { TextField } from 'payload'
import { seoText } from '../translations/text'

export type TitleFieldOptions = {
  readonly localized?: boolean
  readonly maxLength?: number
  readonly minLength?: number
}


export const TitleField = (options: TitleFieldOptions = {}): TextField => {
  return {
    name: 'title',
    type: 'text',
    label: seoText('metaTitleLabel'),
    admin: {
      description: seoText('metaTitleDescription'),
      components: {
        Field: {
          clientProps: {
            maxLength: options.maxLength,
            minLength: options.minLength
          },
          path: '@justanarthur/payload-plugin-seo/client#TitleFieldComponent'
        }
      }
    },
    localized: options.localized,
    maxLength: options.maxLength,
    minLength: options.minLength
  } as unknown as TextField
}
