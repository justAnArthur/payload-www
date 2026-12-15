import type { ContactBasis, ContactStatus, CountryRule, MailKind, Sender } from './types'

const DAY = 24 * 60 * 60 * 1000

/** Cold mail is blocked here unless the host says otherwise, and in each country that has no rule. */
export const DEFAULT_COUNTRIES: Record<string, CountryRule> = {
  AT: { cold: [] },
  CZ: { cold: [] },
  DE: { cold: [] }
}

export const brandsOf = ({ brand }: Pick<Sender, 'brand'>): readonly string[] => (typeof brand === 'string' ? [brand] : brand)

const BASES: Record<Exclude<MailKind, 'cold'>, readonly ContactBasis[]> = {
  transactional: ['optedIn', 'customer'],
  marketing: ['optedIn']
}

export type RuleInput = {
  kind: MailKind
  contact: { status: ContactStatus; basis: ContactBasis; country?: string | null }
  suppressed: boolean
  sender: Sender
  mailBrand: string
  countries: Record<string, CountryRule>
  /** When the contact last got a cold mail, other than the one this follows up. */
  lastColdAt?: Date
  coldPauseDays: number
  /** The message this one follows up, if any. */
  parent?: { status: string; repliedAt?: string | null }
  now: Date
}

/** Every reason why this mail may not go to this contact. Empty means it may. */
export const ruleProblems = (input: RuleInput): string[] => {
  const { kind, contact, sender, parent } = input
  const problems: string[] = []

  if (contact.status === 'optedOut') problems.push('The contact has opted out.')
  else if (contact.status === 'bounced') problems.push('The address of the contact bounced.')
  else if (contact.status !== 'active') problems.push('The contact is not active.')
  else if (input.suppressed) problems.push('The address is on the suppression list.')

  if (!brandsOf(sender).includes(input.mailBrand)) problems.push('The sender belongs to another brand than the mail.')
  problems.push(...transportProblems(kind, sender))

  if (kind === 'cold') {
    const rule = contact.country ? input.countries[contact.country] : undefined
    if (!contact.country) problems.push('The contact has no country, so cold mail is blocked.')
    else if (!rule) problems.push(`There is no rule for ${contact.country}, so cold mail is blocked.`)
    else if (!(rule.cold as readonly ContactBasis[]).includes(contact.basis)) {
      problems.push(`Cold mail to ${contact.country} is blocked for the basis "${contact.basis}".`)
    }
    if (input.lastColdAt && input.now.getTime() - input.lastColdAt.getTime() < input.coldPauseDays * DAY) {
      problems.push(`The contact already got a cold mail in the last ${input.coldPauseDays} days.`)
    }
  } else if (!BASES[kind].includes(contact.basis)) {
    problems.push(`A ${kind} mail needs the basis ${BASES[kind].map((basis) => `"${basis}"`).join(' or ')}.`)
  }

  if (parent) {
    if (parent.repliedAt) problems.push('The contact replied to the first mail.')
    if (parent.status !== 'sent') problems.push('The mail this one follows up was not sent.')
  }

  return problems
}

/** The part of the rules that also holds for a test send to oneself. */
export const transportProblems = (kind: MailKind, { transport }: Sender): string[] =>
  transport.kinds.includes(kind) ? [] : [`The transport "${transport.name}" does not carry ${kind} mail.`]

export type CapacityInput = {
  kind: MailKind
  sender: Sender
  /** Attempts of this sender in the last 24 hours. */
  sentLastDay: number
  lastColdAt?: Date
  now: Date
}

/** Why the sender has to wait, or `null` when it may send now. */
export const capacityProblem = ({ kind, sender, sentLastDay, lastColdAt, now }: CapacityInput): string | null => {
  if (sentLastDay >= sender.dailyCap) return `The sender used its cap of ${sender.dailyCap} mails in 24 hours.`
  if (kind !== 'cold' || !lastColdAt) return null

  if (sender.coldSpacingMinutes === undefined) return 'The sender has no spacing for cold mail.'
  const next = new Date(lastColdAt.getTime() + sender.coldSpacingMinutes * 60_000)
  return next > now ? `The next cold mail of this sender may go at ${next.toISOString()}.` : null
}

/** Monday to Friday; public holidays count as working days. */
export const addWorkingDays = (from: Date, days: number): Date => {
  const date = new Date(from)
  for (let left = days; left > 0; ) {
    date.setUTCDate(date.getUTCDate() + 1)
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) left--
  }
  return date
}
