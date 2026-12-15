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
const start = (change: object, config: object = {}) => () => mailsPlugin({ ...base, ...change })({ ...config } as never)

describe('options stop the app when', () => {
  it.each<[string, object, string]>([
    ['the secret is empty', { secret: '' }, '`secret`'],
    ['the secret is undefined', { secret: undefined }, '`secret`'],
    ['the secret is short', { secret: 'short' }, '`secret`'],
    ['there is no server URL', { serverURL: undefined }, '`serverURL`'],
    ['the server URL is not https', { serverURL: 'http://cms.example.com' }, 'https'],
    ['there is no language', { languages: undefined }, '`languages`'],
    ['a language has no texts', { languages: ['xx'] }, '`labels.xx`'],
    ['there is no brand', { brands: {} }, '`brands`'],
    ['the brand has no address', { brands: { acme: { ...brand, postalAddress: ' ' } } }, 'postalAddress'],
    ['the sender has an unknown brand', { senders: { main: { ...sender, brand: 'x' } } }, '`senders.main.brand`'],
    ['the sender has no cap', { senders: { main: { ...sender, dailyCap: undefined } } }, 'dailyCap'],
    ['the cold sender has no spacing', { senders: { main: { ...sender, coldSpacingMinutes: undefined } } }, 'coldSpacingMinutes'],
    ['a country allows "none"', { countries: { SK: { cold: ['none'] } } }, 'none'],
    ['a country code is not one', { countries: { Slovakia: { cold: [] } } }, 'ISO'],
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
  it('adds the job only when a schedule is set', () => {
    expect(start({})().jobs).toBeUndefined()
    const { jobs } = start({ schedule: { cron: '*/5 * * * *', queue: 'mails' } }, { jobs: { tasks: [{ slug: 'own' }] } })()
    expect(jobs?.tasks?.map(({ slug }) => slug)).toEqual(['own', 'sendDueMails'])
  })
})
