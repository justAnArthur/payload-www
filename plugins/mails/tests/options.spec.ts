import { describe, expect, it } from 'vitest'

import { mailsPlugin } from '../src'
import { resendTransport } from '../src/transports/resend'
import { smtpTransport } from '../src/transports/smtp'
import type { MailsPluginOptions } from '../src/types'
import { brand, fakeTransport, ORIGIN, SECRET } from './app'

const sender = {
  brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport: fakeTransport().transport,
  dailyCap: 5, coldSpacingMinutes: 10
}
const base: MailsPluginOptions = { secret: SECRET, serverURL: ORIGIN, languages: ['en'], brands: { acme: brand }, senders: { main: sender } }
const boxed = (email: string, host = 'smtp.example.com', user = 'me') =>
  ({ ...sender, from: { name: 'A', email }, transport: smtpTransport({ host, port: 465, auth: { user, pass: 'x' } }) })
const marketing = (from: ReturnType<typeof boxed>) =>
  ({ ...from, transport: { ...from.transport, kinds: ['marketing'] as const } })
const ownPath = ({ token }: { token: string }) => `/bye?token=${token}`
const start = (change: object, config: object = {}) => () => mailsPlugin({ ...base, ...change })({ ...config } as never)

describe('options stop the app when', () => {
  it.each<[string, object, string]>([
    ['the secret is empty', { secret: '' }, '`secret`'],
    ['the secret is undefined', { secret: undefined }, '`secret`'],
    ['the secret is short', { secret: 'short' }, '`secret`'],
    ['there is no server URL', { serverURL: undefined }, '`serverURL`'],
    ['the server URL is not https', { serverURL: 'http://cms.example.com' }, 'https'],
    ['there is no language', { languages: undefined }, '`languages`'],
    ['the languages are not a list', { languages: 'en' }, '`languages`'],
    ['a language is there twice', { languages: ['en', 'en'] }, 'twice'],
    ['an opt-out path loses the token', { optOut: { page: () => '/bye', oneClick: () => '/bye' } }, '`optOut.page`'],
    ['an opt-out path leaves the host', { optOut: { page: ownPath, oneClick: ({ token }: { token: string }) => `//x.example/${token}` } }, '`optOut.oneClick`'],
    ['a language has no texts', { languages: ['xx'] }, '`labels.xx`'],
    ['there is no brand', { brands: {} }, '`brands`'],
    ['the brand has no address', { brands: { acme: { ...brand, postalAddress: ' ' } } }, 'postalAddress'],
    ['the sender has an unknown brand', { senders: { main: { ...sender, brand: 'x' } } }, '`senders.main.brand`'],
    ['one mailbox has two cold senders', { senders: { main: sender, second: { ...sender, from: { name: 'B', email: 'A@acme.example' } } } }, 'from a@acme.example'],
    ['one mailbox has two cold senders under two addresses', { senders: { main: boxed('a@acme.example'), second: boxed('alias@acme.example') } }, 'through smtp.example.com as me'],
    ['one Gmail mailbox has two names', { senders: { main: boxed('a@acme.example', 'smtp.gmail.com', 'me@gmail.com'), second: boxed('b@acme.example', 'smtp.googlemail.com', 'Me@googlemail.com') } }, 'through smtp.gmail.com as me@gmail.com'],
    ['a marketing sender uses the mailbox of a cold one', { senders: { main: boxed('a@acme.example'), second: marketing(boxed('b@acme.example')) } }, 'through smtp.example.com as me'],
    ['a cold transport does not name its mailbox', { senders: { main: { ...sender, transport: { ...sender.transport, mailbox: undefined } } } }, '`senders.main.transport.mailbox`'],
    ['a language has no privacy page', { brands: { acme: { ...brand, privacyUrl: { sk: 'https://acme.example/sk' } } } }, 'privacyUrl.en'],
    ['the sender has one unknown brand among others', { senders: { main: { ...sender, brand: ['acme', 'x'] } } }, '"x"'],
    ['the sender has no cap', { senders: { main: { ...sender, dailyCap: undefined } } }, 'dailyCap'],
    ['the cold sender has no spacing', { senders: { main: { ...sender, coldSpacingMinutes: undefined } } }, 'coldSpacingMinutes'],
    ['a country allows "none"', { countries: { SK: { cold: ['none'] } } }, 'none'],
    ['a country code is not one', { countries: { Slovakia: { cold: [] } } }, 'ISO'],
    ['a transport does not send images in a mail', { inlineImages: true }, '`senders.main`'],
    ['a blind copy is not an address', { senders: { main: { ...sender, transport: { ...sender.transport, copies: true }, bcc: ['me@acme.example', 'me'] } } }, '"me", which is not an address'],
    ['a transport does not send blind copies', { senders: { main: { ...sender, bcc: ['me@acme.example'] } } }, 'does not say that it sends copies'],
    ['the blind copies are not a list', { senders: { main: { ...sender, bcc: 'me@acme.example' } } }, 'a list of addresses'],
    ['the media collection is unknown', { mediaCollection: 'media' }, 'mediaCollection']
  ])('%s', (_, change, message) => expect(start(change)).toThrow(message))

  it('a transport lacks its credentials', () => {
    expect(() => resendTransport({ apiKey: '' })).toThrow('`apiKey`')
    expect(() => smtpTransport({ host: '', port: 465 })).toThrow('`host`')
    expect(() => smtpTransport({ host: 'smtp.example.com', port: 465 })).toThrow('`auth`')
    expect(() => smtpTransport({ host: 'smtp.example.com', port: 465, auth: { user: 'a', pass: '' } })).toThrow('`auth`')
    expect(() => smtpTransport({ host: 'localhost', port: Number.NaN })).toThrow('`port`')
  })
})

describe('plugin', () => {
  it('starts with a catcher on this machine, which is no mailbox, also for two senders', () => {
    const transport = smtpTransport({ host: 'localhost', port: 1025 })
    const second = { ...sender, from: { name: 'B', email: 'b@acme.example' }, transport }
    expect(start({ senders: { main: { ...sender, transport }, second } })).not.toThrow()
  })

  it('adds the job only when a schedule is set', () => {
    expect(start({})().jobs).toBeUndefined()
    const { jobs } = start({ schedule: { cron: '*/5 * * * *', queue: 'mails' } }, { jobs: { tasks: [{ slug: 'own' }] } })()
    expect(jobs?.tasks?.map(({ slug }) => slug)).toEqual(['own', 'sendDueMails'])
  })
})
