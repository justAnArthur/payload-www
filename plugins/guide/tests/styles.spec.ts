import { describe, expect, it } from 'vitest'

import { guideBaseStyles, guidePrimitiveStyles } from '../src/generated/styles'
import { THEME_TOKENS } from '../src/options'

const all = `${guideBaseStyles}\n${guidePrimitiveStyles}`
const rules = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((line) => line.includes('{'))

describe('bundled stylesheet', () => {
  it('declares and registers only --pg- custom properties', () => {
    const declared = [...all.matchAll(/(?:^|[{;\s])(--[A-Za-z][\w-]*)\s*:/g)].map(([, name]) => name)
    expect(declared.length).toBeGreaterThan(50)
    expect(declared.filter((name) => !name.startsWith('--pg-'))).toEqual([])
    expect(rules(all).filter((line) => line.startsWith('@property') && !line.startsWith('@property --pg-'))).toEqual([])
  })

  it('reads only its own properties and the admin header height', () => {
    const read = new Set([...all.matchAll(/var\((--[A-Za-z][\w-]*)/g)].map(([, name]) => name))
    expect([...read].filter((name) => !name.startsWith('--pg-'))).toEqual(['--app-header-height'])
  })

  it('scopes every rule under .pg-guide and resets nothing globally', () => {
    const unscoped = rules(all).filter((line) => !line.startsWith('@') && !line.includes('.pg-guide'))
    expect(unscoped).toEqual([])
    // a `.pg-guide *` border or box-sizing reset would reach a preset's components
    expect(all).not.toMatch(/\.pg-guide \*[^{]*\{[^}]*[{;\s](border(-style|-width)?|box-sizing)\s*:/)
  })

  it('declares every public token the theme sets, except the font', () => {
    for (const token of Object.values(THEME_TOKENS).flat()) {
      if (token === '--pg-font') continue
      expect(guideBaseStyles, token).toContain(`${token}:`)
    }
  })
})
