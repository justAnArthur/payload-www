import type { PayloadRequest } from 'payload'

export const MAIL_KINDS = ['transactional', 'marketing', 'cold'] as const
export type MailKind = (typeof MAIL_KINDS)[number]

/** Why this person may be contacted. `referred`: somebody who knows them recommended it. `none` is never enough. */
export const CONTACT_BASES = ['optedIn', 'customer', 'published', 'referred', 'none'] as const
export type ContactBasis = (typeof CONTACT_BASES)[number]

export const CONTACT_STATUSES = ['active', 'optedOut', 'bounced'] as const
export type ContactStatus = (typeof CONTACT_STATUSES)[number]

export const MESSAGE_STATUSES = ['draft', 'approved', 'sending', 'sent', 'failed', 'cancelled'] as const
export type MessageStatus = (typeof MESSAGE_STATUSES)[number]

export type DocID = number | string

/** An image that travels in the mail. The HTML shows it with `src="cid:<contentId>"`. */
export type InlineImage = { contentId: string; filename: string; contentType: string; content: Buffer }

export type OutgoingMail = {
  kind: MailKind
  from: { name: string; email: string }
  to: string
  replyTo?: string
  /** Shown to everybody who gets the mail. */
  cc?: string[]
  /** Shown to nobody. */
  bcc?: string[]
  subject: string
  html: string
  text: string
  headers: Record<string, string>
  /** Only with the option `inlineImages`. */
  inlineImages?: InlineImage[]
  /** Stable per message, for providers that drop repeated requests. */
  idempotencyKey: string
}

export type MailTransport = {
  name: string
  /** The kinds this transport may carry. Anything else is refused before `send` is called. */
  kinds: readonly MailKind[]
  /**
   * Which mailbox it sends from, e.g. server and user. Each has one sender, because the cap is the sender's.
   * Required when it carries cold mail. `null` says that there is none: a mail catcher on this machine.
   */
  mailbox?: string | null
  /** It sends the `inlineImages` of a mail with it. Required for the option of that name. */
  inlineImages?: boolean
  /** It sends `cc` and `bcc`. Required for a mail with copies. */
  copies?: boolean
  /**
   * Resolves once the provider or server accepted the mail, with its message id and the copies it refused. Rejects
   * otherwise; with a `RecipientRejectedError` when the address of `to` does not exist.
   */
  send: (mail: OutgoingMail) => Promise<{ id: string; refused?: string[] }>
}

export type BrandColors = {
  background: string
  card: string
  border: string
  text: string
  muted: string
  accent: string
  button: string
  buttonText: string
  /** The score bar of a hero. By default it has the colors of the button. */
  bar: string
  barText: string
  barMuted: string
  /** The line under the site's name, and the full part of the strip. */
  barAccent: string
  barTrack: string
}

export type Brand = {
  /** Shown as a wordmark when there is no logo. */
  name: string
  /** Legal name of the sender, shown in each mail. */
  company: string
  /** Postal address of the sender, shown in each mail. */
  postalAddress: string
  websiteUrl?: string
  /** One address, or one for each language of the mails. */
  privacyUrl?: string | Record<string, string>
  /** A PNG, JPEG or GIF at an absolute URL; SVG and WebP do not show in every mail client. */
  logo?: {
    url: string
    alt: string
    width: number
    height: number
    /** Writes the name beside it, for a logo that is only a symbol. Leave `alt` empty then. */
    withName?: boolean
  }
  colors?: Partial<BrandColors>
  fonts?: {
    /** CSS font stacks. End them with a font each system has. */
    heading?: string
    body?: string
    /** Stylesheet with the web fonts, for the clients that load them. */
    cssUrl?: string
  }
}

export type Sender = {
  /**
   * Key of the brand this sender writes for, or a list of them. A mail of another brand is refused. Give one
   * mailbox one sender: the cap and the spacing are counted per sender.
   */
  brand: string | readonly string[]
  from: { name: string; email: string }
  replyTo?: string
  /** Gets each mail of this sender as a blind copy, tests excepted, e.g. a mailbox that keeps no sent mail. */
  bcc?: readonly string[]
  transport: MailTransport
  /** Most mails in any 24 hours, test sends not counted. */
  dailyCap: number
  /** Least time between two cold mails. Required when the transport carries cold mail. */
  coldSpacingMinutes?: number
}

/** The bases on which a cold mail may go to this country. An empty list blocks cold mail. */
export type CountryRule = { cold: readonly Exclude<ContactBasis, 'none'>[] }

/** Texts the recipient sees that are not part of a mail's design. */
export type Labels = {
  optOutHint: string
  /** After the opt-out link of a mail with a copy: it opts out the recipient. */
  optOutForContact: string
  optOut: string
  privacy: string
  source: string
  optOutTitle: string
  optOutQuestion: string
  optOutButton: string
  optOutDone: string
  optOutInvalid: string
  optOutTest: string
}

/** A path of the host, e.g. `/unsubscribe?token=${token}`. It has to contain the token as it is. */
export type OptOutPath = (args: { language: string; token: string }) => string

export type MailsAccess = (args: { req: PayloadRequest }) => boolean | Promise<boolean>

export type MailsPluginOptions = {
  /**
   * Signs opt-out links and keys the suppression list. At least 32 characters. Keep it for good:
   * with another secret the links in mails already sent stop working and the list no longer matches.
   */
  secret: string
  /** Public origin for links in mails, e.g. `https://example.com`. Defaults to the config's `serverURL`. */
  serverURL?: string
  /**
   * Languages to write mails in, e.g. `['en', 'sk']`, apart from those of the site. Each mail is then in
   * one language, and goes only to contacts of that language. Without it the texts of a mail are
   * localized like the site, through the config's `localization`; one of the two is required.
   */
  languages?: string[]
  brands: Record<string, Brand>
  senders: Record<string, Sender>
  /** Merged over the defaults, which block cold mail to DE, AT and CZ. A country without a rule is blocked. */
  countries?: Record<string, CountryRule>
  /** A contact who got a cold mail gets no other one, except its follow-up, for this long. Default 90. */
  coldPauseDays?: number
  /** Slug of the upload collection image blocks can pick from. Without it they take a URL. */
  mediaCollection?: string
  /**
   * Sends the images in the mail, so they show without being loaded from the internet. The approval keeps a
   * fingerprint of each image that was seen; before the send they are fetched again, and the mail does not go when
   * one is another. Default `false`: the mail links to them.
   */
  inlineImages?: boolean
  /** Texts per language. `en`, `sk`, `cs`, `de` and `uk` are built in. */
  labels?: Record<string, Partial<Labels>>
  /**
   * Opt-out pages of the host, for an app that keeps public pages out of its API. Without it the plugin
   * shows the page itself, under the API route. Build them with `checkOptOut` and `optOut` from
   * `@justanarthur/payload-plugin-mails/opt-out`.
   */
  optOut?: {
    /** The page a link in a mail opens. It may only ask: mail scanners open each link. */
    page: OptOutPath
    /** Takes the POST that a mail program sends for its own unsubscribe button (RFC 8058), and opts out. */
    oneClick: OptOutPath
  }
  /** Addresses a test may go to, besides the address of the user who sends it. */
  testRecipients?: string[]
  /** Who may do what. Each defaults to the users who can open the admin. */
  access?: {
    /** See mails, contacts, messages and the log. */
    read?: MailsAccess
    /** Change mails, contacts and drafts, and send tests. */
    edit?: MailsAccess
    /** Approve, send, cancel, and lift a suppression. */
    send?: MailsAccess
  }
  /**
   * Adds a job that sends approved mails as caps and spacing allow. Without it a person sends each
   * one by hand. The host has to run the queue (`jobs.autoRun` or a cron on `/api/payload-jobs/run`).
   */
  schedule?: { cron: string; queue: string }
}

export type FindingRow = {
  title?: string
  /** May have links, written as `[words](https://…)`. */
  observed?: string
  sourceName?: string | null
  sourceUrl?: string | null
  /** Only on a finding of a message: its text has the link, or it needs none. */
  withoutSource?: boolean | null
}
export type KeyValueRow = { key?: string; value?: string }
