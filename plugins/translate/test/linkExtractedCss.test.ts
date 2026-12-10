import { beforeAll, describe, expect, it } from 'bun:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { addCssImport, linkExtractedCss } from '../scripts/linkExtractedCss'

describe('addCssImport', () => {
  it('imports the stylesheet right after the use client directive', () => {
    expect(addCssImport('"use client";\nimport { a } from "./a.js";\n', 'client.css'))
      .toBe('"use client";\nimport "./client.css";\nimport { a } from "./a.js";\n')
  })

  it('imports it first when there is no directive', () => {
    expect(addCssImport('export const a = 1;\n', 'index.css')).toBe('import "./index.css";\nexport const a = 1;\n')
  })

  it('refuses to put the import above a directive that is not on the first line', () => {
    expect(() => addCssImport('/* banner */\n"use client";\nexport {};\n', 'client.css'))
      .toThrow('has a directive that isn\'t on its first line')
  })

  it('adds it once', () => {
    const once = addCssImport('"use client";\nexport {};\n', 'client.css')
    expect(addCssImport(once, 'client.css')).toBe(once)
  })
})

describe('linkExtractedCss', () => {

  it('makes the entry import the CSS bun extracted from it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'translator-css-'))
    try {
      await writeFile(join(dir, 'client.js'), '"use client";\nexport const Button = () => null;\n')
      await writeFile(join(dir, 'client.css'), '.translator__modal { display: flex; }\n')
      await writeFile(join(dir, 'index.js'), 'export const plugin = 1;\n')
      await linkExtractedCss(dir)
      expect(await readFile(join(dir, 'client.js'), 'utf8')).toStartWith('"use client";\nimport "./client.css";\n')
      expect(await readFile(join(dir, 'index.js'), 'utf8')).toBe('export const plugin = 1;\n')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('passes on read errors other than a missing entry', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'translator-css-'))
    try {
      // a directory where the entry should be: EISDIR, not ENOENT
      await mkdir(join(dir, 'client.js'))
      await writeFile(join(dir, 'client.css'), '.x {}\n')
      await expect(linkExtractedCss(dir)).rejects.toMatchObject({ code: 'EISDIR' })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('fails the build when a stylesheet has no entry to import it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'translator-css-'))
    try {
      await writeFile(join(dir, 'orphan.css'), '.x {}\n')
      await expect(linkExtractedCss(dir)).rejects.toThrow('orphan.css has no entry orphan.js')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('the built client entry', () => {
  const root = join(dirname(import.meta.path), '..')

  beforeAll(() => {
    const build = Bun.spawnSync(['bun', 'run', 'build'], { cwd: root, stdout: 'ignore', stderr: 'pipe' })
    if (build.exitCode !== 0) throw new Error(`build failed:\n${build.stderr.toString()}`)
  }, 120_000)

  it('keeps "use client" first, then imports its client.css', async () => {
    const code = await readFile(join(root, 'dist/client.js'), 'utf8')
    expect(code).toStartWith('"use client";\nimport "./client.css";\n')
    expect(await readFile(join(root, 'dist/client.css'), 'utf8')).toContain('.translator__modal')
  })
})
