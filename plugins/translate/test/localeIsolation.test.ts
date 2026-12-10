import { describe, expect, it } from 'bun:test'
import { ValidationError } from 'payload'

import { createTranslateTask } from '../src/jobs/createTranslateTask'
import { createTranslateWorkflow } from '../src/jobs/createTranslateWorkflow'
import { copyResolver } from '../src/resolvers/copy'
import { TRANSLATION_STATUS_SLUG } from '../src/review/constants'

const logger = { info: () => {}, warn: () => {}, error: () => {} }

const slugField = { name: 'slug', type: 'text', localized: true, unique: true }
const titleField = { name: 'title', type: 'text', localized: true }

type Row = { id: number; slug?: string | null; title?: string }

/**
 * a payload stand-in for one `pages` collection with a unique localized slug. `docs[locale]`
 * holds every document's values in that locale; `update` enforces the unique index like postgres.
 */
const fakePayload = (docs: Record<string, Row[]>, { failUpdateIn }: { failUpdateIn?: string } = {}) => {
  const updates: { locale: string; data: Record<string, unknown> }[] = []
  const statuses: Record<string, Record<string, unknown>> = {}

  const rowOf = (id: number | string, locale: string) =>
    (docs[locale] ??= []).find((row) => String(row.id) === String(id))

  const payload = {
    logger,
    collections: { [TRANSLATION_STATUS_SLUG]: {} },
    config: {
      collections: [{ slug: 'pages', fields: [slugField, titleField], flattenedFields: [slugField, titleField] }],
      globals: [],
      localization: { defaultLocale: 'sk', locales: ['sk', 'cs', 'de', 'en'] },
      custom: { translator: { resolvers: [copyResolver()] } }
    },
    findByID: async ({ id, locale }: { id: number; locale: string }) => {
      const row = rowOf(id, locale)
      return { id, updatedAt: 't0', slug: row?.slug ?? null, title: row?.title ?? null }
    },
    find: async ({ collection, locale, where }: any) => {
      if (collection === TRANSLATION_STATUS_SLUG) {
        const [{ entity }, { locale: statusLocale }] = where.and
        const row = statuses[`${entity.equals}|${statusLocale.equals}`]
        return { docs: row ? [{ id: `${entity.equals}|${statusLocale.equals}` }] : [] }
      }
      const [{ slug }, { id }] = where.and
      return { docs: (docs[locale] ?? []).filter((row) => row.slug === slug.equals && row.id !== id.not_equals) }
    },
    update: async ({ collection, id, locale, data }: any) => {
      if (collection === TRANSLATION_STATUS_SLUG) {
        Object.assign(statuses[id], data)
        return {}
      }
      if (locale === failUpdateIn) throw new Error(`database unreachable while saving ${locale}`)
      if (typeof data.slug === 'string' && (docs[locale] ?? []).some((row) => row.slug === data.slug && row.id !== id))
        throw new Error('unique index violated: the pre-check should have caught this')
      updates.push({ locale, data })
      const row = rowOf(id, locale)
      if (row) Object.assign(row, data)
      else docs[locale].push({ id, ...data })
      return { id }
    },
    create: async ({ collection, data }: any) => {
      expect(collection).toBe(TRANSLATION_STATUS_SLUG)
      statuses[`${data.entity}|${data.locale}`] = { ...data }
      return data
    }
  }

  return { payload, updates, statuses }
}

const task = createTranslateTask()
const workflow = createTranslateWorkflow()

/** runs the workflow the way Payload's runner does: a task that throws becomes the task's error */
const runWorkflow = async (payload: unknown, input: Record<string, unknown>) => {
  const req = { payload } as any
  const calls: string[] = []
  const tasks = {
    [task.slug]: async (_id: string, { input: taskInput }: { input: any }) => {
      calls.push(taskInput.toLocale)
      const result = await task.handler({ input: taskInput, job: { id: 'job-1' }, req } as any) as any
      return result.output
    }
  }

  const run = workflow.handler({ job: { id: 'job-1', input: { updatedAt: 't0', fromLocale: 'sk', ...input } }, req, tasks } as any)
  return { run: run as Promise<void>, calls }
}

describe('translate workflow locale isolation', () => {
  it('translates the other locales when one locale\'s slug clashes, and records the clash', async () => {
    const { payload, updates, statuses } = fakePayload({
      sk: [{ id: 12, slug: 'kontakt', title: 'Kontakt' }],
      // a cs-only page already owns `kontakt` in cs
      cs: [{ id: 28, slug: 'kontakt', title: 'Kontakt' }]
    })

    const { run, calls } = await runWorkflow(payload, { id: 12, collection: 'pages', toLocales: ['cs', 'de', 'en'], resolver: 'copy' })

    await expect(run).rejects.toThrow('cs: slug clash: `kontakt` already belongs to pages #28 in cs')
    expect(calls).toEqual(['cs', 'de', 'en'])

    // de and en are saved; cs is not written at all, so the cs-only page and page 12 stay as they were
    expect(updates.map(({ locale }) => locale)).toEqual(['de', 'en'])
    expect(updates[0].data).toMatchObject({ slug: 'kontakt', title: 'Kontakt' })
    expect((await payload.findByID({ id: 12, locale: 'cs' })).slug).toBeNull()
    expect((await payload.findByID({ id: 28, locale: 'cs' })).slug).toBe('kontakt')

    expect(statuses['pages:12|cs']).toMatchObject({ failure: 'slug clash: `kontakt` already belongs to pages #28 in cs' })
    expect(statuses['pages:12|de']).toMatchObject({ failure: null })
    expect(statuses['pages:12|de'].sourceHash).toBeString()
    expect(statuses['pages:12|cs'].sourceHash).toBeUndefined()
  })

  it('does not retry a slug clash: the task completes with the failure as its output', async () => {
    const { payload } = fakePayload({
      sk: [{ id: 12, slug: 'kontakt', title: 'Kontakt' }],
      de: [{ id: 34, slug: 'kontakt', title: 'Kontakt' }]
    })

    // Payload retries a task only when its handler throws or returns `state: 'failed'`
    const result = await task.handler({
      input: { id: 12, collection: 'pages', fromLocale: 'sk', toLocale: 'de', resolver: 'copy' },
      job: { id: 'job-1' },
      req: { payload }
    } as any) as any

    expect(result.state).toBeUndefined()
    expect(result.output.failure).toBe('slug clash: `kontakt` already belongs to pages #34 in de')

    // the workflow turns it into a final job error: with no workflow `retries`, Payload never retries it
    expect(workflow.retries).toBeUndefined()
  })

  it('does not retry field validation errors either', async () => {
    const { payload, statuses } = fakePayload({ sk: [{ id: 3, slug: 'o-nas', title: 'O nás' }] })
    payload.update = async () => {
      throw new ValidationError({ collection: 'pages', errors: [{ message: 'too long', path: 'title' }] })
    }

    const result = await task.handler({
      input: { id: 3, collection: 'pages', fromLocale: 'sk', toLocale: 'en', resolver: 'copy' },
      job: { id: 'job-1' },
      req: { payload }
    } as any) as any

    expect(result.output.failure).toStartWith('invalid: ')
    expect(statuses['pages:3|en'].failure).toStartWith('invalid: ')
  })

  it('keeps going after a transient failure and rethrows it so Payload retries that locale', async () => {
    const { payload, updates } = fakePayload(
      { sk: [{ id: 3, slug: 'o-nas', title: 'O nás' }] },
      { failUpdateIn: 'cs' }
    )

    const { run, calls } = await runWorkflow(payload, { id: 3, collection: 'pages', toLocales: ['cs', 'de', 'en'], resolver: 'copy' })

    await expect(run).rejects.toThrow('database unreachable while saving cs')
    expect(calls).toEqual(['cs', 'de', 'en'])
    expect(updates.map(({ locale }) => locale)).toEqual(['de', 'en'])
  })
})

describe('translating the index page', () => {
  it('gives the index the empty slug, and records a clash where another document is the index', async () => {
    const { payload, updates, statuses } = fakePayload({
      sk: [{ id: 1, slug: '', title: 'Domov' }],
      // cs has its own home page; en has none
      cs: [{ id: 17, slug: '', title: 'Domů' }]
    })

    const { run } = await runWorkflow(payload, { id: 1, collection: 'pages', toLocales: ['cs', 'en'], resolver: 'copy' })

    await expect(run).rejects.toThrow('cs: slug clash: the index (empty slug) already belongs to pages #17 in cs')
    expect(updates).toEqual([{ locale: 'en', data: expect.objectContaining({ slug: '', title: 'Domov' }) }])
    expect(statuses['pages:1|cs'].failure).toContain('the index (empty slug)')
    expect(statuses['pages:1|en'].failure).toBeNull()
  })
})
