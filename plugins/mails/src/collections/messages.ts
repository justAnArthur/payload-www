import type { CollectionConfig, Field } from 'payload'
import { APIError } from 'payload'

import { pluginOnly } from '../access'
import { LINKS_HINT } from '../blocks'
import { CONTACTS, MAX_COPIES, MAILS, MESSAGES, PACKAGE_NAME } from '../constants'
import { messageEndpoints } from '../endpoints/messages'
import { idOf } from '../ids'
import type { MailsContext } from '../options'
import type { FindingRow } from '../types'
import { keyValues } from './keyValues'

/** What an approval is about. Once approved, none of it may change. */
const CONTENT = ['mail', 'contact', 'sender', 'cc', 'values', 'findings', 'followUp', 'sendAfter'] as const

const comparable = (value: unknown): unknown => {
  // an unticked box is the same as one that was not there yet
  if (value === null || value === undefined || value === '' || value === false) return undefined
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.length > 0 ? value.map(comparable) : undefined
  if (typeof value !== 'object') return value
  const entries = Object.entries(value).filter(([key]) => key !== 'id').map(([key, entry]) => [key, comparable(entry)])
  const filled = entries.filter(([, entry]) => entry !== undefined)
  return filled.length > 0 ? Object.fromEntries(filled.sort(([a], [b]) => (String(a) < String(b) ? -1 : 1))) : undefined
}

const isSame = (field: string, a: unknown, b: unknown) => {
  const read = (value: unknown) => {
    if (field === 'mail' || field === 'contact') return idOf(value as never)
    if (field === 'sendAfter') return value ? new Date(value as string).toISOString() : undefined
    if (field !== 'followUp') return comparable(value)
    const followUp = (value ?? {}) as { mail?: never; afterWorkingDays?: number }
    return followUp.mail ? [idOf(followUp.mail), followUp.afterWorkingDays] : undefined
  }
  return JSON.stringify(read(a)) === JSON.stringify(read(b))
}

/** What only the plugin writes, in `send/`. */
const STATE = [
  'status', 'error', 'followUpOf', 'approvedAt', 'approvedBy', 'approvedHash', 'sentAt', 'repliedAt', 'kind', 'brand',
  'language', 'to', 'subject', 'providerId', 'html', 'text', 'images'
] as const

/** Also on the fields, not only on their row: the database then lets them be empty. */
const needsSource = (_: unknown, finding: FindingRow | undefined) => !finding?.withoutSource

const written = (field: Field): Field =>
  ({ ...field, access: pluginOnly, admin: { readOnly: true, ...field.admin } }) as Field

const shown = (name: string) => ({ position: 'sidebar' as const, condition: (data: Record<string, unknown>) => Boolean(data?.[name]) })

export const createMessagesCollection = (context: MailsContext): CollectionConfig => {
  const { access, senders } = context
  const senderKeys = Object.keys(senders)

  return {
    slug: MESSAGES,
    labels: { singular: 'Message', plural: 'Messages' },
    access: {
      read: access.read,
      create: access.edit,
      update: access.edit,
      // what went out stays, until the contact is deleted
      delete: async (args) => (await access.edit(args)) && { status: { in: ['draft', 'cancelled'] } }
    },
    admin: {
      group: 'Mails',
      useAsTitle: 'subject',
      defaultColumns: ['contact', 'mail', 'status', 'sender', 'sendAfter', 'sentAt'],
      description: 'One mail for one contact. Save the draft, look at the result below, then approve it.'
    },
    endpoints: messageEndpoints(context),
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'contact', type: 'relationship', relationTo: CONTACTS, required: true, index: true },
          { name: 'mail', type: 'relationship', relationTo: MAILS, required: true }
        ]
      },
      {
        name: 'sender',
        type: 'select',
        required: true,
        defaultValue: senderKeys.length === 1 ? senderKeys[0] : undefined,
        options: senderKeys.map((value) => ({
          label: `${senders[value].from.name} <${senders[value].from.email}>`,
          value
        }))
      },
      {
        name: 'cc',
        type: 'array',
        label: 'Copy to',
        maxRows: MAX_COPIES,
        labels: { singular: 'Address', plural: 'Addresses' },
        admin: { description: 'Shown to the contact. Copy only people who agreed to it; the opt-out link stays the contact\'s.' },
        // instead of Payload's own check of the array, so the number is checked here
        validate: (rows: unknown) => {
          if (Array.isArray(rows) && rows.length > MAX_COPIES) return `At most ${MAX_COPIES} addresses.`
          const emails = ((rows ?? []) as { email?: string }[]).map(({ email }) => email?.trim().toLowerCase())
          const twice = emails.find((email, index) => email && emails.indexOf(email) !== index)
          return twice ? `${twice} is there twice.` : true
        },
        fields: [{ name: 'email', type: 'email', required: true }]
      },
      keyValues('values', 'values', 'Values for this message'),
      {
        name: 'findings',
        type: 'array',
        admin: { description: 'For the block "Numbered findings".' },
        fields: [
          { name: 'title', type: 'text', required: true },
          { name: 'observed', type: 'textarea', required: true, label: 'What was observed', admin: { description: LINKS_HINT } },
          {
            name: 'withoutSource',
            type: 'checkbox',
            defaultValue: false,
            label: 'No source of its own: the text has the link, or needs none'
          },
          {
            type: 'row',
            admin: { condition: needsSource },
            fields: [
              { name: 'sourceName', type: 'text', required: true, admin: { condition: needsSource } },
              { name: 'sourceUrl', type: 'text', required: true, label: 'Source URL', admin: { condition: needsSource } }
            ]
          }
        ]
      },
      {
        name: 'followUp',
        type: 'group',
        label: 'Follow-up',
        admin: {
          description: 'When this mail was sent, a draft of the follow-up is made. It needs its own approval.',
          condition: (data) => !data?.followUpOf
        },
        fields: [
          {
            type: 'row',
            fields: [
              { name: 'mail', type: 'relationship', relationTo: MAILS },
              { name: 'afterWorkingDays', type: 'number', min: 1, max: 60, defaultValue: 5 }
            ]
          }
        ]
      },
      {
        name: 'review',
        type: 'ui',
        admin: { components: { Field: `${PACKAGE_NAME}/client#MessageReview` } }
      },
      written({
        name: 'status',
        type: 'select',
        defaultValue: 'draft',
        index: true,
        options: ['draft', 'approved', 'sending', 'sent', 'failed', 'cancelled'].map((value) => ({
          label: value[0].toUpperCase() + value.slice(1),
          value
        })),
        admin: { position: 'sidebar' }
      }),
      { name: 'sendAfter', type: 'date', label: 'Not before', admin: { position: 'sidebar' } },
      written({ name: 'error', type: 'textarea', label: 'Reason', admin: shown('error') }),
      written({ name: 'followUpOf', type: 'relationship', relationTo: MESSAGES, index: true, admin: shown('followUpOf') }),
      written({ name: 'approvedAt', type: 'date', admin: shown('approvedAt') }),
      written({ name: 'approvedBy', type: 'text', admin: shown('approvedBy') }),
      written({ name: 'sentAt', type: 'date', admin: shown('sentAt') }),
      written({ name: 'repliedAt', type: 'date', admin: shown('repliedAt') }),
      // the approved mail, exactly as it goes out; shown by the review panel
      ...(['kind', 'brand', 'language', 'to', 'subject', 'approvedHash', 'providerId'] as const).map((name) =>
        written({ name, type: 'text', admin: { hidden: true } })
      ),
      written({ name: 'html', type: 'textarea', admin: { hidden: true } }),
      written({ name: 'text', type: 'textarea', admin: { hidden: true } }),
      // a fingerprint by address, when the images travel in the mail
      written({ name: 'images', type: 'json', admin: { hidden: true } })
    ],
    hooks: {
      beforeChange: [
        ({ context: { followUpOf }, data, operation, originalDoc }) => {
          if (operation === 'update' && originalDoc.followUpOf && data.followUp?.mail) {
            throw new APIError('A follow-up cannot have a follow-up.', 422, undefined, true)
          }
          const content = Object.fromEntries(Object.entries(data).filter(([key]) => !STATE.includes(key as never)))
          // also for a duplicate, which brings the whole state of the original
          if (operation === 'create') return { ...content, status: 'draft', followUpOf }

          if (originalDoc.status !== 'draft') {
            const changed = CONTENT.filter((field) => field in data && !isSame(field, data[field], originalDoc[field]))
            if (changed.length > 0) {
              throw new APIError(
                `The message is "${originalDoc.status}", so ${changed.join(', ')} cannot change. Reopen it first.`,
                409, undefined, true
              )
            }
          }
          // Payload fills in the state as it was read before. Writing that back could undo a send or a
          // cancellation that finished in the meantime.
          return content
        }
      ]
    }
  }
}
