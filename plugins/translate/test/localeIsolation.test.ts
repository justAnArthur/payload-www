import { describe, expect, it } from 'bun:test'
import { type PayloadRequest, ValidationError } from 'payload'

import { createTranslateTask } from '../src/jobs/createTranslateTask'
import { createTranslateWorkflow } from '../src/jobs/createTranslateWorkflow'
import { copyResolver } from '../src/resolvers/copy'
import { TRANSLATION_STATUS_SLUG } from '../src/review/constants'
import { storedDoc } from './helpers/storedDoc'

type Log = (entry: { msg: string }) => void
const ignore: Log = () => {}
const logger: { info: Log; warn: Log; error: Log } = { info: ignore, warn: ignore, error: ignore }

const slugField = { name: 'slug', type: 'text', localized: true, unique: true }
const titleField = { name: 'title', type: 'text', localized: true }

type Row = { id: number; slug?: string | null; title?: string }

/** the where clauses the plugin sends: `{ and: [{ field: { equals | not_equals } }, …] }` */
type Condition = Record<string, { equals?: unknown; not_equals?: unknown }>
type FindArgs = { collection: string; locale?: string; where: { and: Condition[] } }
type WriteArgs = { collection: string; id: number | string; locale?: string; data: Record<string, unknown> }
type CreateArgs = { collection: string; data: Record<string, unknown> & { entity?: string; locale?: string } }

const clause = (where: FindArgs['where'], field: string) => where.and.find((each) => field in each)?.[field]

/**
 * a payload stand-in for one `pages` collection with a unique localized slug. `docs[locale]`
 * holds every document's values in that locale; `update` enforces the unique index like postgres.
 */
const fakePayload = (docs: Record<string, Row[]>, { failUpdateIn = [] }: { failUpdateIn?: string[] } = {}) => {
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
    db: {
      findOne: async ({ where }: { where: { id: { equals: number } } }) =>
        storedDoc(Object.fromEntries(Object.keys(docs).map((locale) => [locale, rowOf(where.id.equals, locale)])))
    },
    find: async ({ collection, locale = '', where }: FindArgs) => {
      if (collection === TRANSLATION_STATUS_SLUG) {
        const key = `${clause(where, 'entity')?.equals}|${clause(where, 'locale')?.equals}`
        return { docs: statuses[key] ? [{ id: key }] : [] }
      }
      const slug = clause(where, 'slug')?.equals
      const except = clause(where, 'id')?.not_equals
      return { docs: (docs[locale] ?? []).filter((row) => row.slug === slug && row.id !== except) }
    },
    update: async ({ collection, id, locale = '', data }: WriteArgs): Promise<{ id?: number | string }> => {
      if (collection === TRANSLATION_STATUS_SLUG) {
        Object.assign(statuses[String(id)], data)
        return {}
      }
      if (failUpdateIn.includes(locale)) throw new Error(`database unreachable while saving ${locale}`)
      if (typeof data.slug === 'string' && (docs[locale] ?? []).some((row) => row.slug === data.slug && row.id !== id))
        throw new Error('unique index violated: the pre-check should have caught this')
      updates.push({ locale, data })
      const row = rowOf(id, locale)
      if (row) Object.assign(row, data)
      else docs[locale].push({ ...data, id: Number(id) })
      return { id }
    },
    create: async ({ collection, data }: CreateArgs) => {
      expect(collection).toBe(TRANSLATION_STATUS_SLUG)
      statuses[`${data.entity}|${data.locale}`] = { ...data }
      return data
    }
  }

  return { payload, updates, statuses }
}

const task = createTranslateTask()
const workflow = createTranslateWorkflow()

type FakePayload = ReturnType<typeof fakePayload>['payload']
type TaskInput = { id: number; collection: string; fromLocale: string; toLocale: string; resolver: string }
type TaskArgs = Parameters<typeof task.handler>[0]
type WorkflowArgs = Parameters<typeof workflow.handler>[0]

// the one boundary where the stand-in poses as Payload: the handlers only touch what it implements
const fakeReq = (payload: FakePayload) => ({ payload }) as unknown as PayloadRequest

/** a task's output, or its failure message when the handler returned `state: 'failed'` */
const runTask = async (req: PayloadRequest, input: TaskInput) => {
  const result = await task.handler({ input, job: { id: 'job-1' }, req } as unknown as TaskArgs)
  return 'output' in result
    ? { output: result.output as { failure?: string } }
    : { failed: result.errorMessage }
}

/** runs the workflow the way Payload's runner does: a task that throws becomes the task's error */
const runWorkflow = (payload: FakePayload, input: Omit<TaskInput, 'toLocale' | 'fromLocale'> & { toLocales: string[] }) => {
  const req = fakeReq(payload)
  const calls: string[] = []
  const tasks = {
    [task.slug]: async (_id: string, { input: taskInput }: { input: TaskInput }) => {
      calls.push(taskInput.toLocale)
      const result = await runTask(req, taskInput)
      if (!('output' in result)) throw new Error(result.failed ?? 'task failed')
      return result.output
    }
  }

  const args = { job: { id: 'job-1', input: { updatedAt: 't0', fromLocale: 'sk', ...input } }, req, tasks }
  const run = Promise.resolve(workflow.handler(args as unknown as WorkflowArgs))
  return { run, calls }
}

describe('translate workflow locale isolation', () => {
  it('translates the other locales when one locale\'s slug clashes, and records the clash', async () => {
    const { payload, updates, statuses } = fakePayload({
      sk: [{ id: 12, slug: 'kontakt', title: 'Kontakt' }],
      // a cs-only page already owns `kontakt` in cs
      cs: [{ id: 28, slug: 'kontakt', title: 'Kontakt' }]
    })

    const { run, calls } = runWorkflow(payload, { id: 12, collection: 'pages', toLocales: ['cs', 'de', 'en'], resolver: 'copy' })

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
    const result = await runTask(fakeReq(payload), { id: 12, collection: 'pages', fromLocale: 'sk', toLocale: 'de', resolver: 'copy' })

    expect(result).not.toHaveProperty('failed')
    expect(result.output?.failure).toBe('slug clash: `kontakt` already belongs to pages #34 in de')

    // the workflow turns it into a final job error: with no workflow `retries`, Payload never retries it
    expect(workflow.retries).toBeUndefined()
  })

  it('does not retry field validation errors either', async () => {
    const { payload, statuses } = fakePayload({ sk: [{ id: 3, slug: 'o-nas', title: 'O nás' }] })
    payload.update = async () => {
      throw new ValidationError({ collection: 'pages', errors: [{ message: 'too long', path: 'title' }] })
    }

    const result = await runTask(fakeReq(payload), { id: 3, collection: 'pages', fromLocale: 'sk', toLocale: 'en', resolver: 'copy' })

    expect(result.output?.failure).toStartWith('invalid: ')
    expect(statuses['pages:3|en'].failure).toStartWith('invalid: ')
  })

  it('calls a slug the unique index rejects after the check a slug clash, not invalid data', async () => {
    const { payload, statuses } = fakePayload({ sk: [{ id: 12, slug: 'kontakt', title: 'Kontakt' }] })
    // another save took `kontakt` in cs between the pre-check and this write
    payload.update = async () => {
      throw new ValidationError({ collection: 'pages', errors: [{ message: 'Value must be unique', path: 'slug' }] })
    }

    const result = await runTask(fakeReq(payload), { id: 12, collection: 'pages', fromLocale: 'sk', toLocale: 'cs', resolver: 'copy' })

    expect(result.output?.failure).toBe('slug clash: `kontakt` was taken by another pages document in cs')
    expect(statuses['pages:12|cs'].failure).toStartWith('slug clash: ')
  })

  it('keeps going after a transient failure and rethrows it so Payload retries that locale', async () => {
    const { payload, updates, statuses } = fakePayload(
      { sk: [{ id: 3, slug: 'o-nas', title: 'O nás' }] },
      { failUpdateIn: ['cs', 'en'] }
    )
    const logged: string[] = []
    payload.logger = { ...logger, error: ({ msg }) => { logged.push(msg) } }

    const { run, calls } = runWorkflow(payload, { id: 3, collection: 'pages', toLocales: ['cs', 'de', 'en'], resolver: 'copy' })

    // Payload gets the first error; that task's retry semantics are unchanged
    await expect(run).rejects.toThrow('database unreachable while saving cs')
    expect(calls).toEqual(['cs', 'de', 'en'])
    expect(updates.map(({ locale }) => locale)).toEqual(['de'])

    // the second failing locale is not lost: it is logged and on its translation status
    expect(logged.filter((msg) => msg.includes('the job retries it'))).toEqual([
      expect.stringContaining('pages-3 → cs failed'),
      expect.stringContaining('pages-3 → en failed')
    ])
    expect(statuses['pages:3|en'].failure).toBe('error: database unreachable while saving en')
    expect(statuses['pages:3|cs'].failure).toBe('error: database unreachable while saving cs')
  })
})

describe('translating the index page', () => {
  it('gives the index the empty slug, and records a clash where another document is the index', async () => {
    const { payload, updates, statuses } = fakePayload({
      sk: [{ id: 1, slug: '', title: 'Domov' }],
      // cs has its own home page; en has none
      cs: [{ id: 17, slug: '', title: 'Domů' }]
    })

    const { run } = runWorkflow(payload, { id: 1, collection: 'pages', toLocales: ['cs', 'en'], resolver: 'copy' })

    await expect(run).rejects.toThrow('cs: slug clash: the index (empty slug) already belongs to pages #17 in cs')
    expect(updates).toEqual([{ locale: 'en', data: expect.objectContaining({ slug: '', title: 'Domov' }) }])
    expect(statuses['pages:1|cs'].failure).toContain('the index (empty slug)')
    expect(statuses['pages:1|en'].failure).toBeNull()
  })
})
