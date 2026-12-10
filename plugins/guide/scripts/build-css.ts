/**
 * Builds the guide's stylesheet into `src/generated/styles.ts`, so hosts need no UnoCSS setup:
 * modo-ui's tokens, the UnoCSS utilities the guide and the modo-ui components it renders use, and
 * the prose rules for chapter text. Every rule is scoped under the root class, so nothing reaches
 * the rest of the admin.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

import presetModoUi from '@justanarthur/modo-ui/unocss'
import presetWind4 from '@unocss/preset-wind4'
import { createGenerator } from 'unocss'

import { ROOT_CLASS } from '../src/constants'

const root = join(import.meta.dir, '..')
const scope = `.${ROOT_CLASS}`
const require = createRequire(import.meta.url)
const modoDist = dirname(require.resolve('@justanarthur/modo-ui/tokens.css'))

/** A source file plus every relative module it imports, so a modo-ui entry brings its shared chunks. */
const withImports = (file: string, seen = new Set<string>()): string[] => {
  if (seen.has(file)) return []
  seen.add(file)
  const code = readFileSync(file, 'utf8')
  const imports = [...code.matchAll(/(?:from|import)\s*["'](\.{1,2}\/[^"']+)["']/g)].map(([, path]) => resolve(dirname(file), path))
  return [file, ...imports.flatMap((path) => withImports(path, seen))]
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []
  )

// the modo-ui components the default primitives render
const modoComponents = ['components/data-display/kbd/index.js'].flatMap((entry) => withImports(join(modoDist, entry)))
// only the primitives carry utility classes; chapter prose would add false positives (`table`, `italic`)
const sources = [...walk(join(root, 'src/ui')), ...walk(join(root, 'src/client')), ...modoComponents]

const scopeSelector = (selector: string) =>
  // escaped commas (`grid-cols-[minmax(0\\,1fr)]`) belong to a class name
  selector.split(/(?<!\\),/).map((part) => `${scope} ${part.trim()}`).join(',')

const uno = await createGenerator({
  presets: [presetWind4({ preflights: { reset: false, theme: { mode: 'on-demand' } } }), presetModoUi()],
  // words in the source that happen to be utility names
  blocklist: ['container', 'tab'],
  postprocess: (util) => {
    if (!util.selector.startsWith('@')) util.selector = scopeSelector(util.selector)
  }
})

const { css: utilities } = await uno.generate(sources.map((file) => readFileSync(file, 'utf8')).join('\n'), {
  preflights: true
})

// wind4's theme preflight declares its variables on `:root, :host`; the tokens use `:root, .light, .dark`
const toScope = (css: string) =>
  css
    .replace(/:where\(:root, \.light, \.dark\)/g, scope)
    .replace(/:root,\s*\.light,\s*\.dark/g, scope)
    .replace(/:root,\s*:host/g, scope)
    .replace(/:root/g, scope)

const tokens = toScope(readFileSync(join(modoDist, 'tokens.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')

const base = `
${scope} {
  --guide-radius: 10px;
  color-scheme: light;
  --overlay: 0 0 0;
  color: var(--foreground);
  font-family: var(--guide-font, inherit);
}
html[data-theme='dark'] ${scope} {
  color-scheme: dark;
  --overlay: 255 255 255;
}
${scope} *, ${scope} *::before, ${scope} *::after { box-sizing: border-box; border: 0 solid var(--border); }
${scope} .guide-prose p, ${scope} .guide-prose ul, ${scope} .guide-prose ol:not([class]) { margin: 0; }
${scope} .guide-prose ul { padding-left: 1.25em; display: flex; flex-direction: column; gap: 0.35em; }
${scope} .guide-prose li::marker { color: var(--muted-foreground); }
${scope} .guide-prose a { color: var(--brand); text-decoration: underline; text-decoration-color: color-mix(in oklab, var(--brand) 35%, transparent); text-underline-offset: 3px; }
${scope} .guide-prose a:hover { text-decoration-color: var(--brand); }
${scope} .guide-prose strong { font-weight: 600; }
${scope} .guide-prose code { font-family: ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.88em; padding: 0.1em 0.35em; border-radius: 5px; background: var(--muted); border: 1px solid var(--border); }
${scope} .guide-muted { color: var(--muted-foreground); }
${scope} .guide-table { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--guide-radius); }
${scope} .guide-table table { width: 100%; border-collapse: collapse; font-size: 14px; }
${scope} .guide-table th { text-align: left; font-weight: 600; color: var(--muted-foreground); font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; background: var(--muted); }
${scope} .guide-table th, ${scope} .guide-table td { padding: 9px 14px; border-bottom: 1px solid var(--border); }
${scope} .guide-table tr:last-child td { border-bottom: 0; }
${scope} .guide-table td:not(:first-child), ${scope} .guide-table th:not(:first-child) { width: 1%; white-space: nowrap; text-align: center; }
`

const scopedUtilities = toScope(utilities)
  // wind4 initialises its variables on every element; only the guide's need them
  .replace(/\*, ::before, ::after, ::backdrop\{/g, `${scope}, ${scope} *, ${scope} ::before, ${scope} ::after{`)

const leaks = scopedUtilities
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .filter((line) => /\{/.test(line) && !line.trim().startsWith('@') && !line.includes(scope))
if (leaks.length) throw new Error(`build-css: rules outside ${scope}:\n${leaks.join('\n')}`)

const css = [tokens, base, scopedUtilities].join('\n').replace(/\n{3,}/g, '\n\n')
writeFileSync(
  join(root, 'src/generated/styles.ts'),
  `// Generated by scripts/build-css.ts. Do not edit.\nexport const guideStyles = ${JSON.stringify(css)}\n`
)
console.log(`build-css: ${(css.length / 1024).toFixed(1)} kB from ${sources.length} source files`)
