import type { Config } from 'payload'

import { canAccessAdmin } from './access'
import { CONTACTS, PACKAGE_NAME } from './constants'
import { BUILT_IN_LABELS } from './labels'
import { brandsOf, DEFAULT_COUNTRIES } from './rules'
import type { Brand, CountryRule, Labels, MailsAccess, MailsPluginOptions, OptOutPath, Sender } from './types'

export type Language = { code: string; label: string }

/** The checked options, shared by the collections, the endpoints and the job through closures. */
export type MailsContext = {
  secret: string
  serverURL: string
  languages: Language[]
  /** Texts are localized fields. Otherwise each mail names its one language. */
  localized: boolean
  brands: Record<string, Brand>
  senders: Record<string, Sender>
  countries: Record<string, CountryRule>
  coldPauseDays: number
  mediaCollection?: string
  inlineImages: boolean
  labels: Record<string, Labels>
  testRecipients: string[]
  optOut: { page: OptOutPath; oneClick: OptOutPath }
  access: { read: MailsAccess; edit: MailsAccess; send: MailsAccess }
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/

const fail = (message: string): never => {
  throw new Error(`[${PACKAGE_NAME}] ${message}`)
}

/** Two senders on one mailbox would each have their own cap, so it would send twice as much. */
const checkMailboxes = (senders: Record<string, Sender>) => {
  const seen = new Map<string, string>()
  const claim = (key: string, identity: string) => {
    const other = seen.get(identity)
    if (other) {
      fail(`\`senders.${other}\` and \`senders.${key}\` both send ${identity}, so each would have a cap of its own. Keep one `
        + 'of them, with one `from`; it can write for several brands, with a list in `brand`.')
    }
    seen.set(identity, key)
  }
  for (const [key, { from, transport }] of Object.entries(senders)) {
    if (transport.mailbox) claim(key, `through ${transport.mailbox}`)
    if (!transport.kinds.includes('cold')) continue
    if (!transport.mailbox && transport.mailbox !== null) {
      fail(`\`senders.${key}.transport.mailbox\` is missing. Its transport carries cold mail, so name the mailbox; \`null\` is for a `
        + 'mail catcher on this machine.')
    }
    claim(key, `cold mail from ${from.email.trim().toLowerCase()}`)
  }
}

const isLoopback = (hostname: string) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)

const checkURL = (name: string, url: string) => {
  if (!URL.canParse(url)) fail(`\`${name}\` is not an absolute URL: "${url}".`)
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:' && !(protocol === 'http:' && isLoopback(hostname))) {
    fail(`\`${name}\` must use https: "${url}".`)
  }
}

const readLanguages = (config: Config, own?: string[]): Language[] => {
  if (own) {
    if (!Array.isArray(own) || own.length === 0) fail('`languages` has to be a list with a language in it.')
    const twice = own.find((code, index) => own.indexOf(code) !== index)
    if (twice) fail(`\`languages\` has "${twice}" twice.`)
    return own.map((code) => ({ code, label: code.toUpperCase() }))
  }
  if (!config.localization) {
    return fail('set `languages`, e.g. `["en"]`; the Payload config has no `localization`.')
  }
  return config.localization.locales.map((entry) => {
    if (typeof entry === 'string') return { code: entry, label: entry.toUpperCase() }
    return { code: entry.code, label: typeof entry.label === 'string' ? entry.label : entry.code.toUpperCase() }
  })
}

const readLabels = (languages: Language[], own: MailsPluginOptions['labels'] = {}) =>
  Object.fromEntries(
    languages.map(({ code }) => {
      const labels = { ...BUILT_IN_LABELS[code], ...own[code] }
      const missing = Object.keys(BUILT_IN_LABELS.en).filter((key) => !labels[key as keyof Labels]?.trim())
      if (missing.length > 0) fail(`\`labels.${code}\` lacks ${missing.join(', ')}; "${code}" is not built in.`)
      return [code, labels as Labels]
    })
  )

const checkBrand = (key: string, brand: Brand, languages: Language[]) => {
  for (const field of ['name', 'company', 'postalAddress'] as const) {
    if (!brand[field]?.trim()) fail(`\`brands.${key}.${field}\` is empty; each mail has to show who sends it.`)
  }
  if (brand.websiteUrl) checkURL(`brands.${key}.websiteUrl`, brand.websiteUrl)
  if (typeof brand.privacyUrl === 'string') checkURL(`brands.${key}.privacyUrl`, brand.privacyUrl)
  else if (brand.privacyUrl) {
    for (const { code } of languages) checkURL(`brands.${key}.privacyUrl.${code}`, brand.privacyUrl[code] ?? '')
  }
  if (brand.logo) checkURL(`brands.${key}.logo.url`, brand.logo.url)
  if (brand.fonts?.cssUrl) checkURL(`brands.${key}.fonts.cssUrl`, brand.fonts.cssUrl)
}

const checkSender = (key: string, sender: Sender, brands: Record<string, Brand>) => {
  if (brandsOf(sender).length === 0) fail(`\`senders.${key}.brand\` is empty.`)
  const unknown = brandsOf(sender).find((brand) => !brands[brand])
  if (unknown !== undefined) fail(`\`senders.${key}.brand\` is "${unknown}", which is not in \`brands\`.`)
  if (!sender.from?.name?.trim()) fail(`\`senders.${key}.from.name\` is empty.`)
  if (!EMAIL.test(sender.from.email ?? '')) {
    fail(`\`senders.${key}.from.email\` is not an address: "${sender.from.email}".`)
  }
  if (/[\r\n]/.test(sender.from.name)) fail(`\`senders.${key}.from.name\` has a line break.`)
  if (sender.bcc !== undefined) {
    if (!Array.isArray(sender.bcc)) fail(`\`senders.${key}.bcc\` has to be a list of addresses.`)
    if (sender.bcc.length > 0 && !sender.transport.copies) {
      fail(`\`senders.${key}.bcc\` is set, but its transport does not say that it sends copies.`)
    }
    const wrong = sender.bcc.find((email) => !EMAIL.test(email ?? ''))
    if (wrong !== undefined) fail(`\`senders.${key}.bcc\` has "${wrong}", which is not an address.`)
  }
  if (!Number.isInteger(sender.dailyCap) || sender.dailyCap < 1) {
    fail(`\`senders.${key}.dailyCap\` must be a whole number from 1.`)
  }
  if (sender.transport.kinds.includes('cold') && !(Number(sender.coldSpacingMinutes) > 0)) {
    fail(`\`senders.${key}.coldSpacingMinutes\` is required: its transport carries cold mail.`)
  }
}

const checkCountries = (countries: Record<string, CountryRule>) => {
  for (const [code, rule] of Object.entries(countries)) {
    if (!/^[A-Z]{2}$/.test(code)) fail(`\`countries.${code}\`: use the two-letter ISO code in capitals.`)
    if (!Array.isArray(rule.cold)) fail(`\`countries.${code}.cold\` must be a list of bases.`)
    if ((rule.cold as readonly string[]).includes('none')) fail(`\`countries.${code}.cold\` cannot contain "none".`)
  }
}

/** The host's paths as addresses; checked with a sample, so that a wrong one does not wait for the first mail. */
const readOptOut = (
  own: MailsPluginOptions['optOut'],
  { serverURL, apiRoute, languages }: { serverURL: string; apiRoute: string; languages: Language[] }
): MailsContext['optOut'] => {
  const builtIn: OptOutPath = ({ language, token }) => `${apiRoute}/${CONTACTS}/opt-out/${language}/${token}`
  const { page, oneClick } = own ?? { page: builtIn, oneClick: builtIn }

  const address = (name: string, path: OptOutPath): OptOutPath => {
    if (typeof path !== 'function') fail(`\`optOut.${name}\` has to be a function that gives a path.`)
    for (const { code } of languages) {
      const sample = path({ language: code, token: 'sample.token' })
      if (!/^\/(?![/\\])/.test(sample) || !sample.includes('sample.token')) {
        fail(`\`optOut.${name}\` has to give a path that starts with one "/" and contains the token, not "${sample}".`)
      }
    }
    return (args) => `${serverURL}${path(args)}`
  }
  return { page: address('page', page), oneClick: address('oneClick', oneClick) }
}

/** Checks everything that can be wrong at start, so a bad setup stops the app instead of a mail. */
export const resolveOptions = (options: MailsPluginOptions, config: Config): MailsContext => {
  if (!options.secret || options.secret.length < 32) fail('`secret` must have at least 32 characters.')

  const serverURL = (options.serverURL || config.serverURL || '').replace(/\/+$/, '')
  if (!serverURL) fail('set `serverURL`, here or in the Payload config; opt-out links need it.')
  checkURL('serverURL', serverURL)

  if (Object.keys(options.brands ?? {}).length === 0) fail('`brands` is empty.')
  if (Object.keys(options.senders ?? {}).length === 0) fail('`senders` is empty.')
  const languages = readLanguages(config, options.languages)
  for (const [key, brand] of Object.entries(options.brands)) checkBrand(key, brand, languages)
  for (const [key, sender] of Object.entries(options.senders)) checkSender(key, sender, options.brands)
  checkMailboxes(options.senders)

  if (options.inlineImages) {
    const unable = Object.keys(options.senders).find((key) => !options.senders[key].transport.inlineImages)
    if (unable) fail(`\`inlineImages\` is on, but the transport of \`senders.${unable}\` does not say that it sends them.`)
  }

  const countries = { ...DEFAULT_COUNTRIES, ...options.countries }
  checkCountries(countries)

  const coldPauseDays = options.coldPauseDays ?? 90
  if (!(coldPauseDays >= 0)) fail('`coldPauseDays` must be a number from 0.')

  const { mediaCollection } = options
  if (mediaCollection && !config.collections?.some(({ slug, upload }) => slug === mediaCollection && upload)) {
    fail(`\`mediaCollection\` is "${mediaCollection}", which is not an upload collection of this config.`)
  }

  return {
    secret: options.secret,
    serverURL,
    languages,
    localized: !options.languages,
    brands: options.brands,
    senders: options.senders,
    countries,
    coldPauseDays,
    mediaCollection,
    inlineImages: options.inlineImages ?? false,
    labels: readLabels(languages, options.labels),
    testRecipients: options.testRecipients ?? [],
    optOut: readOptOut(options.optOut, { serverURL, apiRoute: config.routes?.api ?? '/api', languages }),
    access: {
      read: options.access?.read ?? canAccessAdmin,
      edit: options.access?.edit ?? canAccessAdmin,
      send: options.access?.send ?? canAccessAdmin
    }
  }
}
