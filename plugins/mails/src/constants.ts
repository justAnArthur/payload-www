export const PACKAGE_NAME = '@justanarthur/payload-plugin-mails'

export const MAILS = 'mails'
export const CONTACTS = 'mail-contacts'
export const MESSAGES = 'mail-messages'
export const LOG = 'mail-log'
export const SUPPRESSIONS = 'mail-suppressions'
export const LOCKS = 'mail-locks'

/** Copies of one message. */
export const MAX_COPIES = 5

export const SEND_DUE_TASK = 'sendDueMails'

/** In one mail, the logo included. Each one is fetched before an approval. */
export const MAX_IMAGES = 20
/** With the option `inlineImages`, for all of them. In a mail they are a third larger, and many servers stop at 10 MB. */
export const MAX_INLINE_BYTES = 7 * 1024 * 1024
/** How many of them are fetched at one time. */
export const IMAGES_AT_ONCE = 4
