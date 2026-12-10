import { isValidElement } from 'react'

import { DEFAULT_PATH, PACKAGE_NAME } from './constants'
import { strings } from './i18n'
import type { GuideChapterContent, GuideOptions, GuidePrimitiveName, GuideTheme, Localized } from './types'

export const PRIMITIVE_NAMES: readonly GuidePrimitiveName[] = ['Layout', 'Toc', 'Chapter', 'Heading', 'Callout', 'Steps', 'Figure', 'Kbd']

export type ResolvedGuideOptions = Omit<GuideOptions, 'path' | 'label' | 'navLink'> & {
  path: `/${string}`
  label: Localized<string>
  navLink: boolean
}

const fail = (message: string): never => {
  throw new Error(`${PACKAGE_NAME}: ${message}`)
}

const THEME_KEYS: readonly (keyof GuideTheme)[] = ['accent', 'background', 'text', 'mutedText', 'surface', 'border', 'radius', 'font']

/** Every component path a chapter's content names, in all its languages. */
export const contentPaths = (content: Localized<GuideChapterContent>): string[] => {
  if (typeof content === 'string') return [content]
  if (typeof content === 'object' && content !== null && !isValidElement(content) && !Array.isArray(content) && 'en' in content) {
    return Object.values(content).filter((value): value is string => typeof value === 'string')
  }
  return []
}

/** Defaults filled in and every option checked, so a mistake fails at startup instead of on the page. */
export const resolveOptions = (options: GuideOptions = {}): ResolvedGuideOptions => {
  const path = options.path ?? DEFAULT_PATH
  if (!path.startsWith('/') || path === '/') fail(`\`path\` must start with "/" and name a view, got "${path}".`)

  for (const name of Object.keys(options.components ?? {})) {
    if (!(PRIMITIVE_NAMES as readonly string[]).includes(name)) {
      fail(`\`components.${name}\` is not a primitive. Known: ${PRIMITIVE_NAMES.join(', ')}.`)
    }
    const value = options.components?.[name as GuidePrimitiveName]
    if (typeof value !== 'string' || value.trim() === '') fail(`\`components.${name}\` must be a component path such as "@/components/guide#${name}".`)
  }

  for (const key of Object.keys(options.theme ?? {})) {
    if (!(THEME_KEYS as readonly string[]).includes(key)) fail(`\`theme.${key}\` is not a theme token. Known: ${THEME_KEYS.join(', ')}.`)
    const value = options.theme?.[key as keyof GuideTheme]
    // values land in an inline style attribute; refuse anything that could close the declaration
    if (typeof value !== 'string' || /[;{}<>]/.test(value)) fail(`\`theme.${key}\` must be a CSS value without ; { } < >, got ${JSON.stringify(value)}.`)
  }

  for (const chapter of options.chapters ?? []) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(chapter.id)) fail(`chapter id "${chapter.id}" must be lowercase letters, digits and dashes (it is the anchor in the URL).`)
  }

  return {
    ...options,
    path,
    label: options.label ?? { en: strings.en.label, sk: strings.sk.label },
    navLink: options.navLink ?? true
  }
}

/** Theme tokens as CSS custom properties on the guide's root element. */
export const themeStyle = (theme: GuideTheme = {}): Record<string, string> => {
  const style: Record<string, string> = {}
  if (theme.accent) style['--brand'] = theme.accent
  if (theme.background) style['--background'] = theme.background
  if (theme.text) style['--foreground'] = theme.text
  if (theme.mutedText) style['--muted-foreground'] = theme.mutedText
  if (theme.surface) {
    style['--card'] = theme.surface
    style['--muted'] = theme.surface
  }
  if (theme.border) style['--border'] = theme.border
  if (theme.radius) style['--guide-radius'] = theme.radius
  if (theme.font) style['--guide-font'] = theme.font
  return style
}
