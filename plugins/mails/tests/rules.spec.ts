import { describe, expect, it } from 'vitest'

import { addWorkingDays, capacityProblem, DEFAULT_COUNTRIES, type RuleInput, ruleProblems } from '../src/rules'
import { hashEmail, signOptOut, verifyOptOut } from '../src/token'
import { resendTransport } from '../src/transports/resend'
import { smtpTransport } from '../src/transports/smtp'
import { fakeTransport, SECRET } from './app'

const now = new Date('2026-12-15T10:00:00Z')
const sender = {
  brand: 'acme', from: { name: 'A', email: 'a@acme.example' }, transport: fakeTransport().transport,
  dailyCap: 5, coldSpacingMinutes: 10
}

const check = (change: Partial<RuleInput> = {}) =>
  ruleProblems({
    kind: 'cold',
    contact: { status: 'active', basis: 'published', country: 'SK' },
    suppressed: false,
    sender,
    mailBrand: 'acme',
    countries: { ...DEFAULT_COUNTRIES, SK: { cold: ['published'] } },
    coldPauseDays: 90,
    now,
    ...change
  })

const contact = (change: Partial<RuleInput['contact']>) => ({
  contact: { status: 'active', basis: 'published', country: 'SK', ...change } as RuleInput['contact']
})

describe('rules', () => {
  it('lets a published contact in an allowed country through', () => expect(check()).toEqual([]))

  it.each(['DE', 'AT', 'CZ', 'FR', null, undefined])('blocks cold mail to %s', (country) => {
    expect(check(contact({ country }))).toHaveLength(1)
  })

  it('blocks a mail of a brand the sender does not write for', () => {
    expect(check({ mailBrand: 'other' })).toEqual(['The sender belongs to another brand than the mail.'])
    const both = { ...sender, brand: ['acme', 'other'] }
    expect(check({ mailBrand: 'other', sender: both })).toEqual([])
    expect(check({ mailBrand: 'third', sender: both })).toHaveLength(1)
  })

  it('blocks a basis the country does not list', () => {
    expect(check(contact({ basis: 'none' }))).toHaveLength(1)
    expect(check(contact({ basis: 'customer' }))).toHaveLength(1)
  })

  it('lets a recommended contact through only for cold mail, where the country lists it', () => {
    const referred = contact({ basis: 'referred' })
    expect(check(referred)).toEqual(['Cold mail to SK is blocked for the basis "referred".'])
    expect(check({ ...referred, countries: { SK: { cold: ['referred'] } } })).toEqual([])
    for (const kind of ['transactional', 'marketing'] as const) expect(check({ kind, ...referred })).toHaveLength(1)
    expect(Object.values(DEFAULT_COUNTRIES).flatMap(({ cold }) => cold)).toEqual([])
  })

  it.each(['transactional', 'marketing', 'cold'] as const)('never sends %s mail to opted-out or bounced contacts', (kind) => {
    expect(check({ kind, ...contact({ status: 'optedOut', basis: 'optedIn' }) })).toContain('The contact has opted out.')
    expect(check({ kind, ...contact({ status: 'bounced', basis: 'optedIn' }) })).toContain('The address of the contact bounced.')
    expect(check({ kind, ...contact({ basis: 'optedIn' }), suppressed: true })).toContain('The address is on the suppression list.')
    expect(check({ kind, ...contact({ status: null as never, basis: 'optedIn' }) })).toContain('The contact is not active.')
  })

  it('does not let a cold mail go under another name', () => {
    expect(check({ kind: 'transactional' })).toHaveLength(1)
    expect(check({ kind: 'marketing' })).toHaveLength(1)
    expect(check({ kind: 'marketing', ...contact({ basis: 'customer' }) })).toHaveLength(1)
    expect(check({ kind: 'transactional', ...contact({ basis: 'customer' }) })).toEqual([])
    expect(check({ kind: 'marketing', ...contact({ basis: 'optedIn' }) })).toEqual([])
  })

  it('refuses cold mail on Resend, over its API and over SMTP', () => {
    const auth = { user: 'resend', pass: 'x' }
    for (const transport of [
      resendTransport({ apiKey: 'x' }),
      smtpTransport({ host: 'smtp.resend.com', port: 465, auth }),
      smtpTransport({ host: 'SMTP.Resend.com.', port: 587, auth })
    ]) {
      expect(transport.kinds).not.toContain('cold')
      expect(check({ sender: { ...sender, transport } })).toEqual([`The transport "${transport.name}" does not carry cold mail.`])
    }
    expect(smtpTransport({ host: 'smtp.gmail.com', port: 465, auth }).kinds).toContain('cold')
  })

  it('refuses a sender of another brand', () => expect(check({ mailBrand: 'other' })).toHaveLength(1))

  it('leaves a contact alone after a cold mail', () => {
    expect(check({ lastColdAt: new Date('2026-12-01T10:00:00Z') })).toHaveLength(1)
    expect(check({ lastColdAt: new Date('2026-09-01T10:00:00Z') })).toEqual([])
  })

  it('stops a follow-up after a reply, or when the first mail did not go', () => {
    expect(check({ parent: { status: 'sent' } })).toEqual([])
    expect(check({ parent: { status: 'sent', repliedAt: '2026-12-14' } })).toHaveLength(1)
    expect(check({ parent: { status: 'failed' } })).toHaveLength(1)
  })

  it('counts the cap, and the spacing for cold mail only', () => {
    const lastColdAt = new Date(now.getTime() - 9 * 60_000)
    expect(capacityProblem({ kind: 'cold', sender, sentLastDay: 4, now })).toBeNull()
    expect(capacityProblem({ kind: 'cold', sender, sentLastDay: 5, now })).toContain('cap of 5')
    expect(capacityProblem({ kind: 'cold', sender, sentLastDay: 1, lastColdAt, now })).toContain('2026-12-15T10:01:00.000Z')
    expect(capacityProblem({ kind: 'marketing', sender, sentLastDay: 1, lastColdAt, now })).toBeNull()
    expect(capacityProblem({ kind: 'cold', sender, sentLastDay: 1, lastColdAt: new Date(now.getTime() - 600_000), now })).toBeNull()
  })

  it('skips weekends', () => {
    expect(addWorkingDays(now, 5).toISOString()).toBe('2026-12-22T10:00:00.000Z')
    expect(addWorkingDays(new Date('2026-12-18T10:00:00Z'), 1).toISOString()).toBe('2026-12-21T10:00:00.000Z')
  })
})

describe('opt-out tokens', () => {
  const claim = { test: false as const, contact: 7, emailHash: hashEmail(SECRET, 'A@b.example') }

  it('come back as signed', () => {
    expect(verifyOptOut(SECRET, signOptOut(SECRET, claim))).toEqual(claim)
    expect(verifyOptOut(SECRET, signOptOut(SECRET, { test: true }))).toEqual({ test: true })
    expect(hashEmail(SECRET, ' a@B.example ')).toBe(claim.emailHash)
  })

  it('are refused when changed or signed with another secret', () => {
    const [body, signature] = signOptOut(SECRET, claim).split('.')
    const other = Buffer.from(JSON.stringify([8, claim.emailHash])).toString('base64url')
    for (const token of ['', '.', body, `${body}.`, `${other}.${signature}`, `${body}.${signature}x`, `${body}.${signature}.x`]) {
      expect(verifyOptOut(SECRET, token)).toBeNull()
    }
    expect(verifyOptOut(`${SECRET}!`, `${body}.${signature}`)).toBeNull()
  })
})
