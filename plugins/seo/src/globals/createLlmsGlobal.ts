import type { Access, Field, GlobalConfig } from 'payload'

import { seoText, seoTextByLanguage } from '../translations/text'


export type CreateLlmsGlobalOptions = {

  readonly slug?: string

  readonly interfaceName?: string

  /**
   * Collection slugs offered in the per-collection rows. With a list the row is a select,
   * without one a free text field.
   */
  readonly collections?: string[]

  /**
   * Overrides the global's access. Defaults to letting only users of the admin collection
   * (`config.admin.user`) read and update it; the llms.txt routes read it through the local API,
   * which skips access.
   */
  readonly access?: GlobalConfig['access']
}

// any auth collection can log in to the API, but only the admin panel's users edit site settings
export const isAdminUser: Access = ({ req }) =>
  !!req.user && req.user.collection === req.payload.config.admin.user


export const LLMS_GLOBAL_DEFAULT_SLUG = 'llms'


// Editorial overrides for the /llms.txt and /llms-full.txt routes built by
// @justanarthur/payload-www/sitemap. Every field is optional: an empty field falls back to
// the options the route was created with, so adding the global changes nothing until edited.
export const createLlmsGlobal = (
  options: CreateLlmsGlobalOptions = {}
): GlobalConfig => {
  const { slug = LLMS_GLOBAL_DEFAULT_SLUG, interfaceName, collections, access } = options

  const collectionField: Field = collections?.length
    ? { name: 'collection', type: 'select', required: true, options: collections.map(value => ({ label: value, value })) }
    : { name: 'collection', type: 'text', required: true, admin: { description: seoText('llmsCollectionDescription') } }

  return {
    slug,
    label: 'llms.txt',
    access: { read: isAdminUser, update: isAdminUser, ...access },
    admin: {
      description: seoTextByLanguage('llmsDescription')
    },
    fields: [
      {
        name: 'siteName',
        type: 'text',
        localized: true,
        label: seoText('siteNameLabel'),
        admin: { description: seoText('llmsSiteNameDescription') }
      },
      {
        name: 'summary',
        type: 'textarea',
        localized: true,
        label: seoText('llmsSummaryLabel'),
        admin: { description: seoText('llmsSummaryDescription') }
      },
      {
        name: 'details',
        type: 'textarea',
        localized: true,
        label: seoText('llmsDetailsLabel'),
        admin: { description: seoText('llmsDetailsDescription') }
      },
      {
        name: 'showLocales',
        type: 'checkbox',
        label: seoText('llmsShowLocalesLabel'),
        admin: { description: seoText('llmsShowLocalesDescription') }
      },
      {
        name: 'collections',
        type: 'array',
        label: seoText('llmsCollectionsLabel'),
        admin: { description: seoText('llmsCollectionsDescription') },
        fields: [
          collectionField,
          { name: 'title', type: 'text', localized: true, label: seoText('llmsSectionTitleLabel') },
          { name: 'exclude', type: 'checkbox', label: seoText('llmsExcludeCollectionLabel') }
        ]
      },
      {
        name: 'pathSections',
        type: 'array',
        label: seoText('llmsPathSectionsLabel'),
        admin: {
          description: seoText('llmsPathSectionsDescription')
        },
        fields: [
          { name: 'path', type: 'text', required: true, admin: { description: seoText('llmsPathDescription') } },
          { name: 'title', type: 'text', required: true, localized: true, label: seoText('llmsSectionTitleLabel') }
        ]
      },
      {
        name: 'exclude',
        type: 'array',
        label: seoText('llmsExcludeLabel'),
        admin: { description: seoText('llmsExcludeDescription') },
        fields: [{ name: 'value', type: 'text', required: true }]
      },
      {
        name: 'extra',
        type: 'textarea',
        localized: true,
        label: seoText('llmsExtraLabel'),
        admin: { description: seoText('llmsExtraDescription') }
      }
    ],
    interfaceName: interfaceName ?? 'LlmsSettings'
  } as unknown as GlobalConfig
}
