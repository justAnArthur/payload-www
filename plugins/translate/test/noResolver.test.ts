import { describe, expect, it } from 'bun:test'

import { createTranslateTask } from '../src/jobs/createTranslateTask'
import { reviewEndpoints } from '../src/review/endpoints'
import { googleResolver } from '../src/resolvers/google'
import { openAIResolver } from '../src/resolvers/openAI'
import { translateOperation } from '../src/translate/operation'

const logger = { info: () => {}, warn: () => {}, error: () => {} }

const reqWithoutResolvers = () => ({
  payload: {
    logger,
    config: {
      collections: [{ slug: 'pages', fields: [{ name: 'title', type: 'text', localized: true }] }],
      globals: [],
      custom: { translator: { resolvers: [] } }
    },
    findByID: async () => ({ id: 1, title: 'One' })
  }
}) as any

describe('resolvers that need an API key', () => {
  for (const [name, create] of [['openAIResolver', openAIResolver], ['googleResolver', googleResolver]] as const) {
    it.each([[''], ['   '], ['\n\t'], [undefined]])(`${name} throws at config time for %j`, (apiKey) => {
      expect(() => create({ apiKey: apiKey as string })).toThrow(`${name}({ apiKey }) got a blank or missing key`)
    })

    it(`${name} accepts a real key`, () => {
      expect(() => create({ apiKey: 'sk-test' })).not.toThrow()
    })
  }
})

describe('a translation run with no resolver configured', () => {
  it('translateOperation fails naming the missing key', async () => {
    const run = translateOperation({ req: reqWithoutResolvers(), collectionSlug: 'pages', id: 1, locale: 'sk', localeFrom: 'en', resolver: 'openai' })

    await expect(run).rejects.toThrow('`translator({ resolvers })` is empty')
    await expect(run).rejects.toThrow('needs a non-blank OpenAI API key')
  })

  it('the translate job fails naming the missing key', async () => {
    const { handler } = createTranslateTask()
    const run = handler({
      input: { id: 1, collection: 'pages', fromLocale: 'en', toLocale: 'sk' },
      job: { id: 'job-1' },
      req: reqWithoutResolvers()
    } as any)

    await expect(run).rejects.toThrow('`translator({ resolvers })` is empty')
    await expect(run).rejects.toThrow('needs a non-blank OpenAI API key')
  })

  it("the review view's translate action fails with 400 naming the missing key", async () => {
    const endpoint = reviewEndpoints.find((each) => each.path === '/translator/review/translate')!
    const req = {
      user: { id: 1 },
      json: async () => ({ entity: 'pages:1', locale: 'sk' }),
      payload: {
        logger,
        config: {
          localization: { defaultLocale: 'en', locales: ['en', 'sk'] },
          custom: { translator: { collections: ['pages'], globals: [], resolvers: [] } }
        }
      }
    } as any

    const run = Promise.resolve(endpoint.handler(req))
    await expect(run).rejects.toMatchObject({ status: 400 })
    await expect(run).rejects.toThrow('`translator({ resolvers })` is empty')
    await expect(run).rejects.toThrow('needs a non-blank OpenAI API key')
  })
})
