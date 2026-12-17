import type { CollectionConfig } from 'payload'
import { APIError } from 'payload'

import { CONTACTS, MESSAGES } from '../constants'
import { optOutEndpoints } from '../endpoints/optOut'
import type { MailsContext } from '../options'
import { afterTakenOff, isSuppressed } from '../send/suppression'
import { normalizeEmail } from '../token'
import { keyValues } from './keyValues'

export const createContactsCollection = (context: MailsContext): CollectionConfig => {
  const { access, languages } = context

  return {
    slug: CONTACTS,
    labels: { singular: 'Contact', plural: 'Contacts' },
    access: { read: access.read, create: access.edit, update: access.edit, delete: access.edit },
    admin: {
      group: 'Mails',
      useAsTitle: 'email',
      defaultColumns: ['email', 'name', 'company', 'country', 'basis', 'status'],
      listSearchableFields: ['email', 'name', 'company', 'site']
    },
    endpoints: optOutEndpoints(context),
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'email', type: 'email', required: true, unique: true, index: true },
          { name: 'name', type: 'text' }
        ]
      },
      {
        type: 'row',
        fields: [
          { name: 'company', type: 'text' },
          { name: 'site', type: 'text', admin: { description: 'E.g. example.com' } }
        ]
      },
      {
        type: 'row',
        fields: [
          {
            name: 'country',
            type: 'text',
            admin: { description: 'Two-letter code, e.g. SK. Without it no cold mail goes out.' },
            hooks: { beforeValidate: [({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)] },
            validate: (value: string | null | undefined) =>
              !value || /^[A-Z]{2}$/.test(value) || 'Use the two-letter ISO code, e.g. SK.'
          },
          {
            name: 'language',
            type: 'select',
            required: true,
            options: languages.map(({ code, label }) => ({ label, value: code }))
          }
        ]
      },
      {
        name: 'basis',
        type: 'select',
        label: 'Basis for contacting',
        required: true,
        options: [
          { label: 'Opted in', value: 'optedIn' },
          { label: 'Customer', value: 'customer' },
          { label: 'Published business contact', value: 'published' },
          { label: 'Recommended by somebody who knows them', value: 'referred' },
          { label: 'None', value: 'none' }
        ]
      },
      {
        name: 'source',
        type: 'text',
        label: 'Where the contact was found',
        admin: { description: 'A page, a form or an event, or who recommended them; the proof for the basis.' },
        validate: (value: string | null | undefined, { siblingData }: { siblingData: { basis?: string } }) =>
          Boolean(value?.trim()) || siblingData?.basis === 'none'
          || (siblingData?.basis === 'referred' ? 'Name who recommended them.' : 'Needed as the proof for the basis.')
      },
      {
        name: 'optedInAt',
        type: 'date',
        label: 'Opted in on',
        admin: { condition: (_, siblingData) => siblingData?.basis === 'optedIn' },
        validate: (value: unknown, { siblingData }: { siblingData: { basis?: string } }) =>
          Boolean(value) || siblingData?.basis !== 'optedIn' || 'Needed as the proof of the opt-in.'
      },
      {
        name: 'status',
        type: 'select',
        required: true,
        defaultValue: 'active',
        admin: { position: 'sidebar' },
        options: [
          { label: 'Active', value: 'active' },
          { label: 'Opted out', value: 'optedOut' },
          { label: 'Bounced', value: 'bounced' }
        ]
      },
      keyValues('fields', 'contact.fields', 'Custom fields')
    ],
    hooks: {
      beforeValidate: [
        ({ data }) => (typeof data?.email === 'string' ? { ...data, email: normalizeEmail(data.email) } : data)
      ],
      beforeChange: [
        async ({ data, originalDoc, req }) => {
          const { email, status } = { ...originalDoc, ...data }
          if (status === 'active' && (await isSuppressed(context, req.payload, email, req))) {
            throw new APIError(
              `${email} opted out or bounced before, so it cannot be active.`, 422, undefined, true
            )
          }
          return data
        }
      ],
      afterChange: [
        async ({ doc, previousDoc, req }) => {
          if (doc.status === 'active') return
          // a bounce is about the address, so a corrected one is not held back; an opt-out is about the person
          if (doc.status === 'bounced' && previousDoc?.status === 'bounced') return
          await afterTakenOff(context, req.payload, doc, doc.status, req)
        }
      ],
      beforeDelete: [
        // the messages hold the address and the text; the log keeps the attempt without them
        async ({ id, req }) => {
          await req.payload.delete({ collection: MESSAGES, where: { contact: { equals: id } }, req })
        }
      ]
    }
  }
}
