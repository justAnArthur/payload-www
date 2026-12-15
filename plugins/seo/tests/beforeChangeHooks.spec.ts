import type { CollectionConfig, Config, GlobalConfig } from 'payload'
import { describe, expect, it } from 'vitest'

import { seoPlugin } from '../src'

type AnyHook = (args: Record<string, unknown>) => unknown

// payload runs the hooks in order, each on what the one before returned
const save = async (item: CollectionConfig | GlobalConfig | undefined, data: Record<string, unknown>) => {
  for (const hook of (item?.hooks?.beforeChange ?? []) as AnyHook[])
    data = ((await hook({ data, operation: 'update', req: {} })) as Record<string, unknown> | undefined) ?? data
  return data
}

const setTitle = ({ data }: { data: Record<string, unknown> }) => ({ ...data, title: 'From the host hook' })
const stamp = ({ data }: { data: Record<string, unknown> }) => ({ ...data, stamped: true })

const build = (tabbedUI: boolean) => {
  const item = { slug: 'entry', fields: [{ name: 'title', type: 'text' }], hooks: { beforeChange: [setTitle, stamp] } }
  return seoPlugin({
    collections: ['entry'],
    globals: ['entry'],
    tabbedUI,
    openaiApiKey: false,
    autoGenerate: { mode: 'onCreateOrUpdate', deriveFrom: { title: 'title' } }
  })({ collections: [item], globals: [item] } as unknown as Config) as Config
}

describe.each([false, true])('beforeChange hooks of an enabled collection or global (tabbedUI: %s)', (tabbedUI) => {
  it.each(['collections', 'globals'] as const)("%s: the host's hooks run, then the plugin's", async (kind) => {
    const item = build(tabbedUI)[kind]?.find(({ slug }) => slug === 'entry')

    expect(item?.hooks?.beforeChange).toHaveLength(3)
    expect(await save(item, { title: '' })).toMatchObject({
      title: 'From the host hook',
      stamped: true,
      meta: { content: { title: 'From the host hook' } }
    })
  })
})
