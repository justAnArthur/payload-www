/**
 * Post-build step. Bun moves the CSS a module imports into `<entry>.css` and drops the import from
 * `<entry>.js`, so a host renders the components unstyled unless it imports that file itself. This
 * puts the import back, the way `@payloadcms/ui` ships its own styles: the host's bundler loads them
 * with the component.
 *
 * It runs after bunup, not as a bunup plugin: bunup's own `use-client` step runs after every plugin
 * and is what hoists `"use client"` to the top of the entry, so only then is the directive in place.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

const LEADING_DIRECTIVE = /^(["'])use (client|server)\1;?[ \t]*\r?\n/
const ANY_DIRECTIVE = /^[ \t]*(["'])use (client|server)\1;?[ \t]*$/m

/** Imports `cssFile` from an entry's code, after its `use client` directive, which must stay first. */
export const addCssImport = (code: string, cssFile: string): string => {
  const line = `import "./${cssFile}";\n`
  if (code.includes(line)) return code
  const directive = code.match(LEADING_DIRECTIVE)?.[0]
  // a directive after a banner or comment: an import above it would stop it being a directive
  if (!directive && ANY_DIRECTIVE.test(code)) {
    throw new Error(`link-extracted-css: the entry importing ${cssFile} has a directive that isn't on its first line`)
  }
  return (directive ?? '') + line + code.slice(directive?.length ?? 0)
}

/** Makes each `<entry>.js` in `dir` import the `<entry>.css` next to it; throws if a stylesheet has no entry. */
export const linkExtractedCss = async (dir: string) => {
  for (const cssFile of (await readdir(dir)).filter((name) => name.endsWith('.css'))) {
    const entry = join(dir, cssFile.replace(/\.css$/, '.js'))
    const code = await readFile(entry, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
      throw new Error(`link-extracted-css: ${cssFile} has no entry ${basename(entry)} to import it`, { cause: error })
    })
    await writeFile(entry, addCssImport(code, cssFile))
  }
}

if (import.meta.main) await linkExtractedCss(join(import.meta.dir, '../dist'))
