import type { Config, TaskConfig } from 'payload'

import { createContactsCollection } from './collections/contacts'
import { createLogCollection, createSuppressionsCollection, locksCollection } from './collections/internal'
import { createMailsCollection } from './collections/mails'
import { createMessagesCollection } from './collections/messages'
import { SEND_DUE_TASK } from './constants'
import { resolveOptions } from './options'
import { sendDue } from './send/actions'
import type { MailsPluginOptions } from './types'

/**
 * Adds the collections `mails`, `mail-contacts`, `mail-messages`, `mail-log`, `mail-suppressions` and
 * the hidden `mail-locks`, with the endpoints to preview, test, approve and send. Throws when an option
 * is missing or wrong.
 */
export const mailsPlugin = (options: MailsPluginOptions) => (config: Config): Config => {
  const context = resolveOptions(options, config)

  const sendDueTask = {
    slug: SEND_DUE_TASK,
    label: 'Send the approved mails that are due',
    outputSchema: ['sent', 'failed', 'waiting'].map((name) => ({ name, type: 'number' as const })),
    schedule: options.schedule && [options.schedule],
    handler: async ({ req }) => ({ output: await sendDue(context, req.payload) })
  } as TaskConfig<{ input: object; output: { sent: number; failed: number; waiting: number } }>

  return {
    ...config,
    collections: [
      ...(config.collections ?? []),
      createMailsCollection(context, config.routes?.api ?? '/api'),
      createContactsCollection(context),
      createMessagesCollection(context),
      createLogCollection(context),
      createSuppressionsCollection(context),
      locksCollection
    ],
    ...(options.schedule && {
      jobs: { ...config.jobs, tasks: [...(config.jobs?.tasks ?? []), sendDueTask as TaskConfig] }
    })
  }
}
