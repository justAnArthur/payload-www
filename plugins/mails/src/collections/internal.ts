import type { CollectionConfig } from 'payload'

import { CONTACTS, LOCKS, LOG, MESSAGES, SUPPRESSIONS } from '../constants'
import type { MailsContext } from '../options'

const nobody = () => false

/** One row per attempt. Caps and spacing are counted here, so nobody can change or delete it. */
export const createLogCollection = ({ access }: MailsContext): CollectionConfig => ({
  slug: LOG,
  labels: { singular: 'Log entry', plural: 'Send log' },
  access: { read: access.read, create: nobody, update: nobody, delete: nobody },
  admin: {
    group: 'Mails',
    useAsTitle: 'at',
    defaultColumns: ['at', 'type', 'outcome', 'sender', 'contact', 'message', 'by']
  },
  fields: [
    { name: 'at', type: 'date', required: true, index: true, admin: { date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'type', type: 'select', required: true, options: ['message', 'test'] },
    {
      name: 'outcome',
      type: 'select',
      required: true,
      options: ['started', 'sent', 'failed'],
      admin: { description: '"started" for long: the app stopped during the send, so the mail may have gone out.' }
    },
    { name: 'sender', type: 'text', required: true, index: true },
    { name: 'kind', type: 'text', required: true },
    { name: 'contact', type: 'relationship', relationTo: CONTACTS },
    { name: 'message', type: 'relationship', relationTo: MESSAGES },
    { name: 'to', type: 'text', label: 'Test address' },
    { name: 'recipientHash', type: 'text', index: true, admin: { hidden: true } },
    { name: 'by', type: 'text', admin: { description: 'Empty when the scheduled job sent it.' } },
    { name: 'providerId', type: 'text' },
    { name: 'error', type: 'textarea' }
  ]
})

/** Outlives the contacts, without their addresses. Deleting a row makes the address mailable again. */
export const createSuppressionsCollection = ({ access }: MailsContext): CollectionConfig => ({
  slug: SUPPRESSIONS,
  labels: { singular: 'Suppressed address', plural: 'Suppressed addresses' },
  access: { read: access.read, create: nobody, update: nobody, delete: access.send },
  admin: {
    group: 'Mails',
    useAsTitle: 'emailHash',
    defaultColumns: ['emailHash', 'reason', 'createdAt'],
    description: 'Only a fingerprint of each address is kept, so a deleted contact stays off the list of recipients.'
  },
  fields: [
    { name: 'emailHash', type: 'text', required: true, unique: true, index: true },
    { name: 'reason', type: 'select', required: true, options: ['optedOut', 'bounced'] }
  ]
})

export const locksCollection: CollectionConfig = {
  slug: LOCKS,
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  admin: { hidden: true },
  graphQL: false,
  fields: [{ name: 'sender', type: 'text', required: true, unique: true, index: true }]
}
