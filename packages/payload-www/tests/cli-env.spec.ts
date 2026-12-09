import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const run = promisify(execFile)
const cli = path.resolve(import.meta.dirname, '../src/cli/index.ts')
const tsx = path.resolve(import.meta.dirname, '../node_modules/.bin/tsx')

// A config that validates its env at import time, like a fail-closed host app.
const config = `
const slug = process.env.PAYLOAD_WWW_TEST_BLOCK
if (!slug) throw new Error('PAYLOAD_WWW_TEST_BLOCK is not set')
export default { blocks: [{ slug }] }
`

describe('payload-www generate:async-importmap', () => {
  let project: string

  beforeEach(async () => {
    project = await mkdtemp(path.join(tmpdir(), 'payload-www-cli-'))
    await writeFile(path.join(project, 'package.json'), '{ "type": "module" }\n')
    await writeFile(path.join(project, 'payload.config.ts'), config)
    await writeFile(path.join(project, '.env'), 'PAYLOAD_WWW_TEST_BLOCK=fromDotenv\n')
  })

  afterEach(async () => {
    await rm(project, { recursive: true, force: true })
  })

  async function generate(env: NodeJS.ProcessEnv): Promise<string> {
    await run(tsx, [cli, '--config-path', 'payload.config.ts', '--output', 'importMap.ts'], {
      cwd: project,
      env,
    })
    return readFile(path.join(project, 'importMap.ts'), 'utf-8')
  }

  function envWithout(name: string): NodeJS.ProcessEnv {
    const env = { ...process.env }
    delete env[name]
    return env
  }

  it("loads the project's .env before importing the config", async () => {
    const output = await generate(envWithout('PAYLOAD_WWW_TEST_BLOCK'))
    expect(output).toContain('"@/components/blocks/fromDotenv#default"')
  })

  it('keeps a variable already set in the process', async () => {
    const output = await generate({ ...process.env, PAYLOAD_WWW_TEST_BLOCK: 'fromProcess' })
    expect(output).toContain('"@/components/blocks/fromProcess#default"')
    expect(output).not.toContain('fromDotenv')
  })
})
