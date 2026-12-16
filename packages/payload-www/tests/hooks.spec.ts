import { describe, expect, it } from 'vitest'

import { populatePublishedAt } from '../src/collections/hooks/populatePublishedAt'

describe('populatePublishedAt', () => {
  const call = (
    args: { data: Record<string, unknown>; operation: 'create' | 'update'; reqData?: unknown }
  ) =>
    populatePublishedAt({
      data: args.data as never,
      operation: args.operation,
      req: { data: args.reqData } as never
    } as never)

  it('stamps publishedAt on create when not set', () => {
    const result = call({
      data: { title: 'X' },
      operation: 'create',
      reqData: { title: 'X' }
    })
    expect(result).toMatchObject({ title: 'X' })
    expect((result as { publishedAt: Date }).publishedAt).toBeInstanceOf(Date)
  })

  it('stamps publishedAt on update when not set', () => {
    const result = call({
      data: { title: 'X' },
      operation: 'update',
      reqData: { title: 'X' }
    })
    expect((result as { publishedAt: Date }).publishedAt).toBeInstanceOf(Date)
  })

  it('does not overwrite an existing publishedAt when data already carries it', () => {
    const existing = new Date('2024-01-01T00:00:00.000Z')
    const result = call({
      data: { title: 'X', publishedAt: existing },
      operation: 'create',
      reqData: { publishedAt: existing }
    })
    expect((result as { publishedAt: Date }).publishedAt).toBe(existing)
  })

  it('leaves a draft without a date, and stamps it when it is published', () => {
    const draft = { title: 'X', _status: 'draft' }
    expect(call({ data: draft, operation: 'create', reqData: draft })).toBe(draft)
    expect(call({ data: draft, operation: 'update', reqData: draft })).toBe(draft)

    const published = { title: 'X', _status: 'published' }
    const result = call({ data: published, operation: 'update', reqData: published })
    expect((result as { publishedAt: Date }).publishedAt).toBeInstanceOf(Date)
  })

  it('keeps the stored publishedAt when a partial update leaves it out of the request', () => {
    const stored = '2024-01-01T00:00:00.000Z'
    const result = call({
      // payload fills the fields the request left out from the stored document
      data: { title: 'Y', publishedAt: stored },
      operation: 'update',
      reqData: { title: 'Y' }
    })
    expect(result).toMatchObject({ title: 'Y', publishedAt: stored })
  })

  it('returns data unchanged when req.data is missing', () => {
    const data = { title: 'X' }
    const result = call({
      data,
      operation: 'create',
      reqData: undefined
    })
    expect(result).toBe(data)
  })
})
