import {
  BoldFeature,
  FixedToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  UnderlineFeature,
  UnorderedListFeature
} from '@payloadcms/richtext-lexical'
import type { Block, Field, TextField } from 'payload'

/** Only what `render/richText.tsx` can turn into a mail. Links take a URL, which may be a placeholder. */
const editor = lexicalEditor({
  features: [
    FixedToolbarFeature(),
    ParagraphFeature(),
    BoldFeature(),
    ItalicFeature(),
    UnderlineFeature(),
    UnorderedListFeature(),
    OrderedListFeature(),
    LinkFeature({
      enabledCollections: [],
      // the default URL field rewrites what it does not know as a URL, placeholders included
      fields: ({ defaultFields }) => [
        ...defaultFields.filter(({ name }) => !name || !['url', 'doc', 'newTab'].includes(name)),
        { name: 'url', type: 'text', label: 'URL', required: true }
      ]
    })
  ]
})

export const LINKS_HINT = 'A link is written as [words](https://example.com).'

/** `localized` follows the site's languages; without it a mail is written in the one language it names. */
export const createBlocks = ({ localized, mediaCollection }: { localized: boolean; mediaCollection?: string }): Block[] => {
  const text = (name: string, field: Partial<TextField> = {}) =>
    ({ name, type: 'text', localized, required: true, ...field }) as TextField

  const Heading: Block = {
    slug: 'mailHeading',
    interfaceName: 'MailHeadingBlock',
    labels: { singular: 'Heading', plural: 'Headings' },
    fields: [
      text('eyebrow', { required: false, admin: { description: 'Small line above the heading.' } }),
      text('text'),
      {
        name: 'level',
        type: 'select',
        required: true,
        defaultValue: 'h1',
        options: [
          { label: 'Large', value: 'h1' },
          { label: 'Small', value: 'h2' }
        ]
      }
    ]
  }

  const Text: Block = {
    slug: 'mailText',
    interfaceName: 'MailTextBlock',
    labels: { singular: 'Text', plural: 'Texts' },
    fields: [{ name: 'content', type: 'richText', localized, required: true, editor }]
  }

  const Button: Block = {
    slug: 'mailButton',
    interfaceName: 'MailButtonBlock',
    labels: { singular: 'Button', plural: 'Buttons' },
    fields: [text('label'), text('url', { label: 'URL' })]
  }

  const picture = (): Field[] => [
    ...(mediaCollection
      ? [
          {
            name: 'media',
            type: 'upload',
            relationTo: mediaCollection,
            admin: { description: 'PNG, JPEG or GIF; other formats do not show in every mail client.' },
            filterOptions: { mimeType: { in: ['image/png', 'image/jpeg', 'image/gif'] } }
          } as Field
        ]
      : []),
    {
      name: 'url',
      type: 'text',
      label: 'URL',
      required: !mediaCollection,
      admin: {
        description: mediaCollection ? 'Used when no file is picked, e.g. {{values.screenshot}}.' : undefined
      }
    },
    text('alt', { label: 'Alternative text' })
  ]

  const image: Block = {
    slug: 'mailImage',
    interfaceName: 'MailImageBlock',
    labels: { singular: 'Image', plural: 'Images' },
    fields: [
      ...picture(),
      { name: 'width', type: 'number', min: 16, max: 600, admin: { description: 'In pixels; empty for full width.' } }
    ]
  }

  const hasScore = (_: unknown, block: { hasScore?: boolean } | undefined) => block?.hasScore !== false

  const Hero: Block = {
    slug: 'mailHero',
    interfaceName: 'MailHeroBlock',
    labels: { singular: 'Hero', plural: 'Heroes' },
    fields: [
      ...picture(),
      { name: 'link', type: 'text', admin: { description: 'Where the picture leads; may be empty. Must be the first block.' } },
      {
        name: 'hasScore',
        type: 'checkbox',
        defaultValue: true,
        label: 'Score under the picture'
      },
      {
        type: 'row',
        admin: { condition: hasScore },
        fields: [
          text('label', { admin: { condition: hasScore, description: 'Above the score, e.g. Score on example.com' } }),
          text('score', { admin: { condition: hasScore, description: 'E.g. {{values.score}}' } }),
          text('of', { label: 'Of', admin: { condition: hasScore, description: 'Beside the score, e.g. of 100' } })
        ]
      },
      {
        type: 'row',
        admin: { condition: hasScore },
        fields: [
          text('site', { required: false, admin: { condition: hasScore, description: 'E.g. {{contact.site}}' } }),
          text('note', { required: false, admin: { condition: hasScore, description: 'One short line under the site.' } })
        ]
      },
      {
        name: 'max',
        type: 'number',
        min: 1,
        defaultValue: 100,
        admin: { condition: hasScore, description: 'The highest score, for the strip under it. Empty for no strip.' }
      }
    ]
  }

  const Stats: Block = {
    slug: 'mailStats',
    interfaceName: 'MailStatsBlock',
    labels: { singular: 'Stat panels', plural: 'Stat panels' },
    fields: [
      {
        name: 'items',
        type: 'array',
        required: true,
        minRows: 1,
        maxRows: 3,
        fields: [
          text('label'),
          text('note', { required: false }),
          text('value', { admin: { description: 'E.g. {{values.met}}' } }),
          text('unit', { required: false, admin: { description: 'Small text after the value.' } })
        ]
      }
    ]
  }

  const Divider: Block = {
    slug: 'mailDivider',
    interfaceName: 'MailDividerBlock',
    labels: { singular: 'Divider', plural: 'Dividers' },
    fields: []
  }

  const Findings: Block = {
    slug: 'mailFindings',
    interfaceName: 'MailFindingsBlock',
    labels: { singular: 'Numbered findings', plural: 'Numbered findings' },
    fields: [
      {
        name: 'from',
        type: 'select',
        required: true,
        defaultValue: 'message',
        options: [
          { label: 'The findings of each message', value: 'message' },
          { label: 'The same for everybody', value: 'mail' }
        ]
      },
      {
        name: 'items',
        type: 'array',
        minRows: 1,
        admin: { condition: (_, block) => block?.from === 'mail' },
        fields: [
          text('title'),
          { name: 'observed', type: 'textarea', localized, required: true, admin: { description: LINKS_HINT } },
          text('sourceName', { required: false, admin: { description: 'With a URL, or leave both empty.' } }),
          { name: 'sourceUrl', type: 'text', label: 'Source URL' }
        ]
      }
    ]
  }

  const Footer: Block = {
    slug: 'mailFooter',
    interfaceName: 'MailFooterBlock',
    labels: { singular: 'Footer text', plural: 'Footer texts' },
    fields: [
      {
        name: 'content',
        type: 'richText',
        localized,
        required: true,
        editor,
        admin: {
          description: 'Shown under the card. The company, its address and the opt-out link are added below by themselves.'
        }
      }
    ]
  }

  const Columns: Block = {
    slug: 'mailColumns',
    interfaceName: 'MailColumnsBlock',
    labels: { singular: 'Columns', plural: 'Columns' },
    fields: [
      {
        name: 'columns',
        type: 'array',
        required: true,
        minRows: 2,
        maxRows: 3,
        fields: [{ name: 'blocks', type: 'blocks', required: true, blocks: [Heading, Text, Button, image] }]
      }
    ]
  }

  return [Hero, Heading, Text, Button, image, Columns, Stats, Findings, Divider, Footer]
}
