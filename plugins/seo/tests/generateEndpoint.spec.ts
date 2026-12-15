import type { Config, PayloadRequest } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { openaiMessage } = vi.hoisted(() => ({ openaiMessage: vi.fn(async () => ({ title: 'From OpenAI' })) }))
vi.mock('../src/openai/message', () => ({ openaiMessage }))

import { seoPlugin } from '../src'
import type { SEOPluginConfig } from '../src/types'

const generateSEO = vi.fn(async () => ({ title: 'From the host' }))

const generate = async (user: { collection: string } | null, source: 'ai' | 'fn', options: SEOPluginConfig = {}) => {
  const config = seoPlugin({ generateSEO, ...options })({ collections: [] } as unknown as Config) as Config
  const endpoint = config.endpoints?.find(({ path }) => path === '/plugin-seo/generate')
  if (!endpoint) throw new Error('the plugin added no generate endpoint')
  return endpoint.handler({
    user,
    json: async () => ({ source, doc: { title: 'Text' } }),
    payload: {
      config: { admin: { user: 'users' } },
      collections: { users: { config: {} }, customers: { config: {} } },
      // a site with no users yet, which canAccessAdmin opens to everyone
      find: async () => ({ docs: [] })
    }
  } as unknown as PayloadRequest)
}

describe('POST /plugin-seo/generate', () => {
  beforeEach(() => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it.each([
    ['a visitor', null, 'ai'],
    ['a visitor', null, 'fn'],
    ['a user of another collection', { collection: 'customers' }, 'ai'],
    ['a user of another collection', { collection: 'customers' }, 'fn']
  ] as const)('refuses %s (%j, source %s) and generates nothing', async (_, user, source) => {
    await expect(generate(user, source)).rejects.toMatchObject({ status: 401 })
    expect(openaiMessage).not.toHaveBeenCalled()
    expect(generateSEO).not.toHaveBeenCalled()
  })

  it('generates for a user of the admin panel', async () => {
    const ai = await generate({ collection: 'users' }, 'ai')
    expect(await ai.json()).toEqual({ meta: { title: 'From OpenAI' } })

    const fn = await generate({ collection: 'users' }, 'fn')
    expect(await fn.json()).toEqual({ meta: { title: 'From the host' } })
  })

  it('never calls the model with openaiApiKey: false, whatever the environment holds', async () => {
    const response = await generate({ collection: 'users' }, 'ai', { openaiApiKey: false })
    expect(await response.json()).toEqual({ meta: {} })
    expect(openaiMessage).not.toHaveBeenCalled()
  })
})
