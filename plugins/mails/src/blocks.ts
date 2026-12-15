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

const localizedText = (name: string, field: Partial<TextField> = {}) =>
  ({ name, type: 'text', localized: true, required: true, ...field }) as TextField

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

const Heading: Block = {
  slug: 'mailHeading',
  interfaceName: 'MailHeadingBlock',
  labels: { singular: 'Heading', plural: 'Headings' },
  fields: [
    localizedText('eyebrow', { required: false, admin: { description: 'Small line above the heading.' } }),
    localizedText('text'),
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
  fields: [{ name: 'content', type: 'richText', localized: true, required: true, editor }]
}

const Button: Block = {
  slug: 'mailButton',
  interfaceName: 'MailButtonBlock',
  labels: { singular: 'Button', plural: 'Buttons' },
  fields: [localizedText('label'), localizedText('url', { label: 'URL' })]
}

const createImage = (mediaCollection?: string): Block => ({
  slug: 'mailImage',
  interfaceName: 'MailImageBlock',
  labels: { singular: 'Image', plural: 'Images' },
  fields: [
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
    localizedText('alt', { label: 'Alternative text' }),
    { name: 'width', type: 'number', min: 16, max: 600, admin: { description: 'In pixels; empty for full width.' } }
  ]
})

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
        localizedText('label'),
        localizedText('note', { required: false }),
        localizedText('value', { admin: { description: 'E.g. {{values.met}}' } }),
        localizedText('unit', { required: false, admin: { description: 'Small text after the value.' } })
      ]
    }
  ]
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
        localizedText('title'),
        { name: 'observed', type: 'textarea', localized: true, required: true },
        localizedText('sourceName'),
        { name: 'sourceUrl', type: 'text', label: 'Source URL', required: true }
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
      localized: true,
      required: true,
      editor,
      admin: {
        description: 'Shown under the card. The company, its address and the opt-out link are added below by themselves.'
      }
    }
  ]
}

export const createBlocks = (mediaCollection?: string): Block[] => {
  const image = createImage(mediaCollection)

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

  return [Heading, Text, Button, image, Columns, Stats, Findings, Footer]
}
