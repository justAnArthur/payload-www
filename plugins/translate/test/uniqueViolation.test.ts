import { describe, expect, it } from 'bun:test'
import { ValidationError } from 'payload'

import { isUniqueViolation } from '../src/review/recordTranslationStatus'

const validationError = (path: string) => new ValidationError({ errors: [{ message: 'Value must be unique', path }] })

describe('isUniqueViolation', () => {
  it('matches sqlite, which names one column of the (entity, locale) index', () => {
    expect(isUniqueViolation(validationError('entity'))).toBe(true)
    expect(isUniqueViolation(validationError('locale'))).toBe(true)
  })

  it('matches postgres, which reports the whole key from the constraint detail', () => {
    expect(isUniqueViolation(validationError('entity, locale'))).toBe(true)
    expect(isUniqueViolation(validationError('entity,locale'))).toBe(true)
  })

  it('rethrows any other error', () => {
    expect(isUniqueViolation(validationError('failure'))).toBe(false)
    expect(isUniqueViolation(validationError('entity, failure'))).toBe(false)
    expect(isUniqueViolation(new Error('connection lost'))).toBe(false)
  })
})
