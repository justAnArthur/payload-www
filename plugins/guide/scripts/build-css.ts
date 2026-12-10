/**
 * Builds the guide's stylesheet into `src/generated/styles.ts`, so hosts need no UnoCSS setup.
 *
 * Two parts, which `options.stylesheet` picks from:
 * - base: modo-ui's tokens and the rules for chapter text (`.guide-prose`, `.guide-table`, `.guide-muted`);
 * - primitives: the UnoCSS utilities the default primitives and the modo-ui components they render use.
 *
 * Nothing reaches the rest of the admin: every rule is scoped under the root class, and every custom
 * property the guide declares is prefixed `--pg-`, so it can't clash with a preset's or the admin's
 * tokens (`--background`, `--accent`, …). `@property` registrations are global by nature; they
 * register `--pg-un-*` names only. The public tokens are the ones `options.theme` sets; the rest
 * are internal.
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
    // without a global `border: 0 solid` reset a width alone draws nothing, so each width utility
    // sets the style of the same sides; the reset would strip borders from a preset's components
    for (const [property] of [...util.entries]) {
      if (/^border(-[a-z]+)?-width$/.test(String(property))) util.entries.push([String(property).replace(/-width$/, '-style'), 'solid'])
    }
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

/**
 * modo-ui 4 wraps its tokens in a global `@layer theme`. The guide renames every token to `--pg-*` scoped to
 * `.pg-guide`, so that layer guards nothing here; it would only add a cascade layer named `theme` that merges
 * with the host's own layers, and nothing of the guide's may reach the admin. So the tokens stay unlayered.
 */
const unlayer = (css: string) => {
  let out = ''
  let from = 0
  for (const { index } of css.matchAll(/@layer\s+theme\s*\{/g)) {
    if (index < from) throw new Error('build-css: nested @layer theme in modo-ui tokens.css')
    const open = css.indexOf('{', index)
    let depth = 0
    let end = open
    for (; end < css.length; end++) {
      if (css[end] === '{') depth++
      else if (css[end] === '}' && --depth === 0) break
    }
    if (end === css.length) throw new Error('build-css: unclosed @layer theme in modo-ui tokens.css')
    out += css.slice(from, index) + css.slice(open + 1, end)
    from = end + 1
  }
  return out + css.slice(from)
}

const tokens = unlayer(toScope(readFileSync(join(modoDist, 'tokens.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, ''))
if (tokens.includes('@layer')) throw new Error('build-css: modo-ui tokens.css has a cascade layer the guide does not unwrap')

const primitives = toScope(utilities)
  // wind4 initialises its variables on every element; only the guide's need them
  .replace(/\*, ::before, ::after, ::backdrop\{/g, `${scope}, ${scope} *, ${scope} ::before, ${scope} ::after{`)

/* ── `--pg-` prefix ── */

// modo-ui names (without `modo-ui-`) → the public names `options.theme` documents
const PUBLIC: Record<string, string> = {
  brand: 'accent',
  background: 'background',
  foreground: 'text',
  'muted-foreground': 'muted-text',
  card: 'surface',
  muted: 'surface-muted',
  border: 'border'
}
const PUBLIC_ONLY = new Set([...Object.values(PUBLIC), 'radius', 'font'])

const declared = (css: string) => new Set([...css.matchAll(/(?:^|[{;\s])--([A-Za-z][\w-]*)\s*:|@property\s+--([A-Za-z][\w-]*)/g)].map((m) => m[1] ?? m[2]))

// the admin's own properties, read as they are
const EXTERNAL = new Set(['app-header-height'])

// every other name the guide declares or reads (some, like `--un-rotate-x`, only with a fallback)
const names = new Set(
  [...`${tokens}\n${primitives}`.matchAll(/(?:var\(\s*|@property\s+|^|[{;\s])--([A-Za-z][\w-]*)/g)]
    .map(([, name]) => name)
    .filter((name) => !EXTERNAL.has(name) && !name.startsWith('pg-'))
)

// modo-ui's tokens drop their `modo-ui-` prefix under `--pg-`; one whose name a public token takes
// (modo's own `--modo-ui-accent`, `--modo-ui-radius`) moves aside
const unprefixed = (name: string) => name.replace(/^modo-ui-/, '')
const pgName = (name: string) => PUBLIC[name] ?? (PUBLIC_ONLY.has(name) ? `modo-${name}` : name)
const renamed = new Map([...names].map((name) => [name, `pg-${pgName(unprefixed(name))}`]))
const targets = [...renamed.values()]
if (new Set(targets).size !== targets.length) throw new Error('build-css: two custom properties get the same --pg- name')

// declarations, `var()` and `@property` only, never selectors (escaped there: `var\(--x\)`)
const prefix = (css: string) =>
  css.replace(/(var\(\s*|@property\s+|^|[{;\s])--([A-Za-z][\w-]*)/gm, (whole, before: string, name: string) =>
    renamed.has(name) ? `${before}--${renamed.get(name)}` : whole
  )

/* ── hand-written rules, in the public names ── */

const base = `
${scope} {
  --pg-radius: 10px;
  /* modo-ui 3 declared Kbd's corner as 5px; modo-ui 4 derives it from a rem knob (4.06px on the admin's 13px root) */
  --pg-radius-box: 5px;
  --pg-overlay: 0 0 0;
  color-scheme: light;
  color: var(--pg-text);
  font-family: var(--pg-font, inherit);
}
html[data-theme='dark'] ${scope} {
  color-scheme: dark;
  --pg-overlay: 255 255 255;
}
${scope} .guide-prose p, ${scope} .guide-prose ul, ${scope} .guide-prose ol:not([class]) { margin: 0; }
${scope} .guide-prose ul { padding-left: 1.25em; display: flex; flex-direction: column; gap: 0.35em; }
${scope} .guide-prose li::marker { color: var(--pg-muted-text); }
${scope} .guide-prose a { color: var(--pg-accent); text-decoration: underline; text-decoration-color: color-mix(in oklab, var(--pg-accent) 35%, transparent); text-underline-offset: 3px; }
${scope} .guide-prose a:hover { text-decoration-color: var(--pg-accent); }
${scope} .guide-prose strong { font-weight: 600; }
${scope} .guide-prose code { font-family: ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.88em; padding: 0.1em 0.35em; border-radius: 5px; background: var(--pg-surface-muted); border: 1px solid var(--pg-border); }
${scope} .guide-muted { color: var(--pg-muted-text); }
${scope} .guide-table { overflow-x: auto; border: 1px solid var(--pg-border); border-radius: var(--pg-radius); }
${scope} .guide-table table { width: 100%; border-collapse: collapse; font-size: 14px; }
${scope} .guide-table th { text-align: left; font-weight: 600; color: var(--pg-muted-text); font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; background: var(--pg-surface-muted); }
${scope} .guide-table th, ${scope} .guide-table td { padding: 9px 14px; border-bottom: 1px solid var(--pg-border); }
${scope} .guide-table tr:last-child td { border-bottom: 0; }
${scope} .guide-table td:not(:first-child), ${scope} .guide-table th:not(:first-child) { width: 1%; white-space: nowrap; text-align: center; }
`

const tidy = (css: string) => css.replace(/\n{3,}/g, '\n\n').trim()
const baseCss = tidy(`${prefix(tokens)}\n${base}`)
const primitivesCss = tidy(prefix(primitives))

/* ── leak checks ── */

for (const [part, css] of Object.entries({ base: baseCss, primitives: primitivesCss })) {
  const lines = css.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
  // a bare `@media …{` / `@supports …{` line only opens a block; the rules inside are checked line by line
  const opensBlock = (line: string) => /^@(media|supports|layer|container)[^{}]*\{$/.test(line.trim())
  const unscoped = lines.filter((line) => line.includes('{') && !line.trim().startsWith('@property') && !opensBlock(line) && !line.includes(scope))
  const foreignProperty = lines.filter((line) => line.trim().startsWith('@property') && !/^@property\s+--pg-/.test(line.trim()))
  const foreignDeclaration = [...declared(css)].filter((name) => !name.startsWith('pg-'))
  if (unscoped.length) throw new Error(`build-css: ${part} has rules outside ${scope}:\n${unscoped.join('\n')}`)
  if (foreignProperty.length) throw new Error(`build-css: ${part} registers properties without --pg-:\n${foreignProperty.join('\n')}`)
  if (foreignDeclaration.length) throw new Error(`build-css: ${part} declares properties without --pg-: ${foreignDeclaration.join(', ')}`)
}
const unknownVar = [...`${baseCss}\n${primitivesCss}`.matchAll(/var\(--([A-Za-z][\w-]*)/g)]
  .map(([, name]) => name)
  .filter((name) => !name.startsWith('pg-') && !EXTERNAL.has(name))
if (unknownVar.length) throw new Error(`build-css: reads properties without --pg-: ${[...new Set(unknownVar)].join(', ')}`)

writeFileSync(
  join(root, 'src/generated/styles.ts'),
  `// Generated by scripts/build-css.ts. Do not edit.\n` +
    `/** Tokens and the rules for chapter text. */\nexport const guideBaseStyles = ${JSON.stringify(baseCss)}\n` +
    `/** Utilities of the default primitives. */\nexport const guidePrimitiveStyles = ${JSON.stringify(primitivesCss)}\n`
)
console.log(`build-css: base ${(baseCss.length / 1024).toFixed(1)} kB, primitives ${(primitivesCss.length / 1024).toFixed(1)} kB from ${sources.length} source files`)
