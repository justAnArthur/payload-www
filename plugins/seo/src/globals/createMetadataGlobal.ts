import type { GlobalConfig } from 'payload'

import { seoText, seoTextByLanguage } from '../translations/text'


export type CreateMetadataGlobalOptions = {

  readonly slug?: string

  readonly interfaceName?: string
}


export const METADATA_GLOBAL_DEFAULT_SLUG = 'metadata'


// Drives Organization / WebSite / Product JSON-LD on every page. Fields are grouped
// by their schema.org role so an operator editing one schema doesn't accidentally
// touch another's data. `shared` carries fields reused across all 3 schemas; `organization`
// and `product` hold schema-specific fields. WebSite has no operator-editable data
// beyond shared (inLanguage / publisher / potentialAction are derived or static).
export const createMetadataGlobal = (
  options: CreateMetadataGlobalOptions = {}
): GlobalConfig => {
  const { slug = METADATA_GLOBAL_DEFAULT_SLUG, interfaceName } = options

  return {
    slug,
    admin: {
      description: seoTextByLanguage('metadataGroupDescription')
    },
    label: seoText('metadataGroupLabel'),
    fields: [
      {
        name: 'shared',
        type: 'group',
        label: seoText('sharedGroupLabel'),
        admin: {
          description: seoText('sharedGroupDescription')
        },
        fields: [
          {
            name: 'name',
            type: 'text',
            localized: true,
            label: seoText('siteNameLabel'),
            admin: {
              description: seoText('siteNameDescription')
            }
          },
          {
            name: 'description',
            type: 'textarea',
            localized: true,
            label: seoText('siteDescriptionLabel'),
            admin: {
              description: seoText('siteDescriptionDescription')
            }
          },
          {
            name: 'logo',
            type: 'text',
            label: seoText('siteLogoLabel'),
            admin: {
              description: seoText('siteLogoDescription')
            }
          }
        ]
      },
      {
        name: 'organization',
        type: 'group',
        label: seoText('organizationGroupLabel'),
        admin: {
          description: seoText('organizationGroupDescription')
        },
        fields: [
          {
            name: 'sameAs',
            type: 'array',
            label: seoText('siteSameAsLabel'),
            admin: {
              description: seoText('siteSameAsDescription')
            },
            fields: [
              {
                name: 'value',
                type: 'text',
                required: true,
                admin: {
                  description: seoText('siteSameAsValueDescription')
                }
              }
            ]
          }
        ]
      },
      {
        name: 'product',
        type: 'group',
        label: seoText('productGroupLabel'),
        admin: {
          description: seoText('productGroupDescription')
        },
        fields: [
          {
            name: 'offers',
            type: 'group',
            label: seoText('siteOffersLabel'),
            admin: {
              description: seoText('siteOffersDescription')
            },
            fields: [
              {
                name: 'price',
                type: 'text',
                label: seoText('siteOffersPriceLabel'),
                admin: {
                  description: seoText('siteOffersPriceDescription')
                }
              },
              {
                name: 'priceCurrency',
                type: 'text',
                label: seoText('siteOffersCurrencyLabel'),
                admin: {
                  description: seoText('siteOffersCurrencyDescription')
                }
              },
              {
                name: 'availability',
                type: 'select',
                label: seoText('siteOffersAvailabilityLabel'),
                defaultValue: 'https://schema.org/InStock',
                options: [
                  { label: seoText('availabilityInStock'), value: 'https://schema.org/InStock' },
                  { label: seoText('availabilityOutOfStock'), value: 'https://schema.org/OutOfStock' },
                  { label: seoText('availabilityPreOrder'), value: 'https://schema.org/PreOrder' },
                  { label: seoText('availabilityDiscontinued'), value: 'https://schema.org/Discontinued' },
                  { label: seoText('availabilityLimitedAvailability'), value: 'https://schema.org/LimitedAvailability' },
                  { label: seoText('availabilitySoldOut'), value: 'https://schema.org/SoldOut' },
                  { label: seoText('availabilityBackOrder'), value: 'https://schema.org/BackOrder' }
                ],
                admin: {
                  description: seoText('siteOffersAvailabilityDescription')
                }
              }
            ]
          }
        ]
      },
      {
        name: 'twitterSite',
        type: 'text',
        label: seoText('twitterSiteLabel'),
        admin: {
          description: seoText('twitterSiteDescription')
        }
      },
      {
        name: 'twitterCreator',
        type: 'text',
        label: seoText('twitterCreatorLabel'),
        admin: {
          description: seoText('twitterCreatorDescription')
        }
      },
      {
        name: 'defaultOgImage',
        type: 'text',
        label: seoText('defaultOgImageLabel'),
        admin: {
          description: seoText('defaultOgImageDescription')
        }
      },
      {
        name: 'keywords',
        type: 'text',
        localized: true,
        label: seoText('defaultKeywordsLabel'),
        admin: {
          description: seoText('defaultKeywordsDescription')
        }
      }
    ],
    interfaceName: interfaceName ?? 'MetadataSiteDefaults'
  } as unknown as GlobalConfig
}