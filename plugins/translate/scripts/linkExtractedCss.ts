import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'

import type { BuildOutputFile, BunupPlugin } from 'bunup'

const DIRECTIVE = /^(["'])use (client|server)\1;?[ \t]*\r?\n/

/** Imports `cssFile` from an entry's code, after its `use client` directive, which must stay first. */
export const addCssImport = (code: string, cssFile: string): string => {
  const line = `import "./${cssFile}";\n`
  if (code.includes(line)) return code
  const directive = code.match(DIRECTIVE)?.[0] ?? ''
  return directive + line + code.slice(directive.length)
}

/** Makes each emitted `<entry>.js` import the `<entry>.css` bun extracted from it; throws if there's no such entry. */
export const linkCssFiles = async (files: Pick<BuildOutputFile, 'fullPath' | 'pathRelativeToOutdir'>[]) => {
  for (const css of files.filter((file) => file.fullPath.endsWith('.css'))) {
    const entry = css.fullPath.replace(/\.css$/, '.js')
    const code = await readFile(entry, 'utf8').catch(() => {
      throw new Error(`link-extracted-css: ${css.pathRelativeToOutdir} has no entry ${basename(entry)} to import it`)
    })
    await writeFile(entry, addCssImport(code, basename(css.fullPath)))
  }
}

/**
 * Bun moves the CSS a module imports into `<entry>.css` and drops the import from `<entry>.js`, so a
 * host renders the components unstyled unless it imports that file itself. This puts the import back,
 * the way `@payloadcms/ui` ships its own styles: the host's bundler loads them with the component.
 */
export const linkExtractedCss = (): BunupPlugin => ({
  name: 'link-extracted-css',
  hooks: { onBuildDone: ({ files }) => linkCssFiles(files) }
})
