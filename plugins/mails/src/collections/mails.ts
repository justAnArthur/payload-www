import type { CollectionConfig, Field } from 'payload'
import { APIError } from 'payload'

import { createBlocks } from '../blocks'
import { MAILS, MESSAGES } from '../constants'
import { mailEndpoints } from '../endpoints/mails'
import type { MailsContext } from '../options'

export const createMailsCollection = (context: MailsContext, apiRoute: string): CollectionConfig => {
  const { access, brands, languages, localized, mediaCollection } = context
  const brandKeys = Object.keys(brands)

  return {
    slug: MAILS,
    labels: { singular: 'Mail', plural: 'Mails' },
    access: { read: access.read, create: access.edit, update: access.edit, delete: access.edit },
    admin: {
      group: 'Mails',
      useAsTitle: 'name',
      defaultColumns: ['name', 'kind', 'brand', 'updatedAt'],
      description: 'Use variables such as {{contact.name}}, {{contact.fields.x}}, {{values.x}} and {{findings.count}}.',
      livePreview: {
        url: `${apiRoute}/${MAILS}/preview`,
        breakpoints: [
          { name: 'phone', label: 'Phone', width: 375, height: 720 },
          { name: 'desktop', label: 'Desktop', width: 720, height: 900 }
        ]
      }
    },
    endpoints: mailEndpoints(context),
    fields: [
      { name: 'name', type: 'text', required: true, admin: { description: 'Only shown here.' } },
      {
        type: 'row',
        fields: [
          {
            name: 'kind',
            type: 'select',
            required: true,
            options: [
              { label: 'Transactional (opted in or customer)', value: 'transactional' },
              { label: 'Marketing (opted in)', value: 'marketing' },
              { label: 'Cold, one to one', value: 'cold' }
            ]
          },
          {
            name: 'brand',
            type: 'select',
            required: true,
            defaultValue: brandKeys.length === 1 ? brandKeys[0] : undefined,
            options: brandKeys.map((value) => ({ label: brands[value].name, value }))
          }
        ]
      },
      ...(localized
        ? []
        : [
            {
              name: 'language',
              type: 'select',
              required: true,
              defaultValue: languages.length === 1 ? languages[0].code : undefined,
              options: languages.map(({ code, label }) => ({ label, value: code })),
              admin: { description: 'The mail goes only to contacts of this language.' }
            } satisfies Field
          ]),
      { name: 'subject', type: 'text', required: true, localized },
      {
        name: 'preheader',
        type: 'text',
        localized,
        admin: { description: 'The line that inboxes show after the subject.' }
      },
      { name: 'blocks', type: 'blocks', required: true, blocks: createBlocks({ localized, mediaCollection }) }
    ],
    hooks: {
      beforeDelete: [
        async ({ id, req }) => {
          const { totalDocs } = await req.payload.count({
            collection: MESSAGES,
            where: { or: [{ mail: { equals: id } }, { 'followUp.mail': { equals: id } }] },
            req
          })
          if (totalDocs > 0) {
            throw new APIError(`${totalDocs} message(s) use this mail, so it cannot be deleted.`, 409, undefined, true)
          }
        }
      ]
    }
  }
}
