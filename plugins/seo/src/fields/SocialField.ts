import type { GroupField, LabelFunction, SelectField, TextField, UploadField } from 'payload'
import { seoText } from '../translations/text'

export type SocialFieldOptions = {
  
  readonly relationTo?: string

  readonly localized?: boolean
}

type Option = { label: LabelFunction; value: string }

const OG_TYPES: Option[] = [
  { label: seoText('ogTypeWebsite'), value: 'website' },
  { label: seoText('ogTypeArticle'), value: 'article' },
  { label: seoText('ogTypeProfile'), value: 'profile' },
  { label: seoText('ogTypeBook'), value: 'book' },
  { label: seoText('ogTypeMusic'), value: 'music' },
  { label: seoText('ogTypeVideo'), value: 'video' }
]

const TWITTER_CARDS: Option[] = [
  { label: seoText('twitterCardSummary'), value: 'summary' },
  { label: seoText('twitterCardSummaryLargeImage'), value: 'summary_large_image' },
  { label: seoText('twitterCardApp'), value: 'app' },
  { label: seoText('twitterCardPlayer'), value: 'player' }
]

const ogImage = (relationTo?: string, localized?: boolean): UploadField | TextField =>
  relationTo
    ? ({
      name: 'ogImage',
      type: 'upload',
      relationTo,
      label: seoText('ogImageLabel'),
      localized
    } as unknown as UploadField)
    : ({
      name: 'ogImage',
      type: 'text',
      label: seoText('ogImageUrlLabel'),
      admin: { description: seoText('ogImageUrlDescription') },
      localized
    } as unknown as TextField)

const twitterImage = (relationTo?: string, localized?: boolean): UploadField | TextField =>
  relationTo
    ? ({
      name: 'twitterImage',
      type: 'upload',
      relationTo,
      label: seoText('twitterImageLabel'),
      localized
    } as unknown as UploadField)
    : ({
      name: 'twitterImage',
      type: 'text',
      label: seoText('twitterImageUrlLabel'),
      admin: { description: seoText('twitterImageUrlDescription') },
      localized
    } as unknown as TextField)


export const SocialField = (options: SocialFieldOptions = {}): GroupField => {
  const { relationTo, localized } = options

  return {
    name: 'social',
    type: 'group',
    label: seoText('socialLabel'),
    admin: {
      description: seoText('socialDescription')
    },
    fields: [
      
      {
        name: 'ogTitle',
        type: 'text',
        label: seoText('ogTitleLabel'),
        admin: { description: seoText('ogTitleDescription') },
        localized
      } as unknown as TextField,
      {
        name: 'ogDescription',
        type: 'textarea',
        label: seoText('ogDescriptionLabel'),
        admin: { description: seoText('ogDescriptionDescription') },
        localized
      } as unknown as TextField,
      ogImage(relationTo, localized),
      {
        name: 'ogType',
        type: 'select',
        label: seoText('ogTypeLabel'),
        admin: { description: seoText('ogTypeDescription') },
        options: OG_TYPES,
        defaultValue: 'website'
      } as unknown as SelectField,

      {
        name: 'twitterCard',
        type: 'select',
        label: seoText('twitterCardLabel'),
        options: TWITTER_CARDS,
        defaultValue: 'summary_large_image'
      } as unknown as SelectField,
      {
        name: 'twitterTitle',
        type: 'text',
        label: seoText('twitterTitleLabel'),
        admin: { description: seoText('twitterTitleDescription') },
        localized
      } as unknown as TextField,
      {
        name: 'twitterDescription',
        type: 'textarea',
        label: seoText('twitterDescriptionLabel'),
        localized
      } as unknown as TextField,
      twitterImage(relationTo, localized)
    ]
  } as unknown as GroupField
}
