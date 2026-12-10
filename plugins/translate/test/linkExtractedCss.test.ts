import { describe, expect, it } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { addCssImport, linkCssFiles } from '../scripts/linkExtractedCss'

describe('addCssImport', () => {
  it('imports the stylesheet right after the use client directive', () => {
    expect(addCssImport('"use client";\nimport { a } from "./a.js";\n', 'client.css'))
      .toBe('"use client";\nimport "./client.css";\nimport { a } from "./a.js";\n')
  })

  it('imports it first when there is no directive', () => {
    expect(addCssImport('export const a = 1;\n', 'index.css')).toBe('import "./index.css";\nexport const a = 1;\n')
  })

  it('adds it once', () => {
    const once = addCssImport('"use client";\nexport {};\n', 'client.css')
    expect(addCssImport(once, 'client.css')).toBe(once)
  })
})

describe('linkCssFiles', () => {
  const run = (dir: string, names: string[]) =>
    linkCssFiles(names.map((name) => ({ fullPath: join(dir, name), pathRelativeToOutdir: name })))

  it('makes the entry import the CSS bun extracted from it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'translator-css-'))
    try {
      await writeFile(join(dir, 'client.js'), '"use client";\nexport const Button = () => null;\n')
      await writeFile(join(dir, 'client.css'), '.translator__modal { display: flex; }\n')
      await writeFile(join(dir, 'index.js'), 'export const plugin = 1;\n')
      await run(dir, ['client.js', 'client.css', 'index.js'])
      expect(await readFile(join(dir, 'client.js'), 'utf8')).toStartWith('"use client";\nimport "./client.css";\n')
      expect(await readFile(join(dir, 'index.js'), 'utf8')).toBe('export const plugin = 1;\n')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('fails the build when a stylesheet has no entry to import it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'translator-css-'))
    try {
      await writeFile(join(dir, 'orphan.css'), '.x {}\n')
      await expect(run(dir, ['orphan.css'])).rejects.toThrow('orphan.css has no entry orphan.js')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
