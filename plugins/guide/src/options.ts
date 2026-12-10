import { isValidElement } from 'react'

import { BUILT_IN_CHAPTER_IDS, DEFAULT_PATH, PACKAGE_NAME } from './constants'
import { strings } from './i18n'
import type { GuideChapterContent, GuideLanguageSource, GuideOptions, GuidePrimitiveName, GuideStylesheet, GuideTheme, Localized } from './types'

export const PRIMITIVE_NAMES: readonly GuidePrimitiveName[] = ['Layout', 'Toc', 'Chapter', 'Heading', 'Callout', 'Steps', 'Figure', 'Kbd']

export type ResolvedGuideOptions = Omit<GuideOptions, 'language' | 'path' | 'label' | 'navLink' | 'stylesheet'> & {
  language: GuideLanguageSource
  path: `/${string}`
  label: Localized<string>
  navLink: boolean
  stylesheet: GuideStylesheet
}

const STYLESHEETS: readonly GuideStylesheet[] = ['all', 'base', 'none']
const LANGUAGE_SOURCES: readonly GuideLanguageSource[] = ['contentLocale', 'adminLanguage']

const fail = (message: string): never => {
  throw new Error(`${PACKAGE_NAME}: ${message}`)
}

const THEME_KEYS: readonly (keyof GuideTheme)[] = ['accent', 'background', 'text', 'mutedText', 'surface', 'surfaceMuted', 'border', 'radius', 'font']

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

  if (options.language !== undefined && !LANGUAGE_SOURCES.includes(options.language)) {
    fail(`\`language\` must be one of ${LANGUAGE_SOURCES.map((value) => JSON.stringify(value)).join(', ')}, got ${JSON.stringify(options.language)}.`)
  }

  if (options.stylesheet !== undefined && !STYLESHEETS.includes(options.stylesheet)) {
    fail(`\`stylesheet\` must be one of ${STYLESHEETS.map((value) => JSON.stringify(value)).join(', ')}, got ${JSON.stringify(options.stylesheet)}.`)
  }

  for (const key of Object.keys(options.theme ?? {})) {
    if (!(THEME_KEYS as readonly string[]).includes(key)) fail(`\`theme.${key}\` is not a theme token. Known: ${THEME_KEYS.join(', ')}.`)
    const value = options.theme?.[key as keyof GuideTheme]
    // values land in an inline style attribute; refuse anything that could close the declaration
    if (typeof value !== 'string' || /[;{}<>]/.test(value)) fail(`\`theme.${key}\` must be a CSS value without ; { } < >, got ${JSON.stringify(value)}.`)
  }

  // a chapter can be placed next to a built-in chapter or a host chapter listed before it
  const known = new Set<string>(BUILT_IN_CHAPTER_IDS)
  const hostIds = new Set<string>()
  for (const chapter of options.chapters ?? []) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(chapter.id)) fail(`chapter id "${chapter.id}" must be lowercase letters, digits and dashes (it is the anchor in the URL).`)
    if (hostIds.has(chapter.id)) fail(`two chapters have the id "${chapter.id}".`)
    hostIds.add(chapter.id)

    const position = chapter.position
    if (typeof position === 'object' && position !== null) {
      const anchor = 'before' in position ? position.before : position.after
      if (anchor === chapter.id || !known.has(anchor)) {
        fail(`chapter "${chapter.id}" is positioned relative to "${anchor}", which is not a built-in chapter or a chapter listed before it (known: ${[...known].join(', ')}).`)
      }
    } else if (position !== undefined && position !== 'start' && position !== 'end') {
      fail(`chapter "${chapter.id}" has an invalid position ${JSON.stringify(position)}.`)
    }
    known.add(chapter.id)
  }

  for (const id of Object.keys(options.builtInChapters ?? {})) {
    if (!(BUILT_IN_CHAPTER_IDS as readonly string[]).includes(id)) fail(`\`builtInChapters.${id}\` is not a built-in chapter. Known: ${BUILT_IN_CHAPTER_IDS.join(', ')}.`)
  }

  return {
    ...options,
    language: options.language ?? 'contentLocale',
    path,
    label: options.label ?? { en: strings.en.label, sk: strings.sk.label },
    navLink: options.navLink ?? true,
    stylesheet: options.stylesheet ?? 'all'
  }
}

/** The public tokens: what a theme key sets, and what a preset may read or set on `.pg-guide`. */
export const THEME_TOKENS = {
  accent: ['--pg-accent'],
  background: ['--pg-background'],
  text: ['--pg-text'],
  mutedText: ['--pg-muted-text'],
  // without `surfaceMuted`, `surface` sets the quieter variant too (see themeStyle)
  surface: ['--pg-surface'],
  surfaceMuted: ['--pg-surface-muted'],
  border: ['--pg-border'],
  radius: ['--pg-radius'],
  font: ['--pg-font']
} as const satisfies Record<keyof GuideTheme, readonly `--pg-${string}`[]>

/** Theme tokens as CSS custom properties on the guide's root element. */
export const themeStyle = (theme: GuideTheme = {}): Record<string, string> => {
  const style: Record<string, string> = {}
  for (const key of THEME_KEYS) {
    const value = theme[key]
    if (value) for (const token of THEME_TOKENS[key]) style[token] = value
  }
  // the quieter panels (table heads, code chips) follow `surface` unless they get their own colour
  if (theme.surface && !theme.surfaceMuted) style['--pg-surface-muted'] = theme.surface
  return style
}
