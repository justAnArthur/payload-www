import type { BUILT_IN_CHAPTER_IDS } from './constants'
import type { ComponentType, ReactNode } from 'react'

/** Languages the built-in chapters are written in. */
export type GuideLanguage = 'en' | 'sk'

/**
 * What the guide's language follows (`options.language`):
 * - `'contentLocale'`: the content locale selected in the admin, then the default content locale,
 *   then the admin UI language, then English;
 * - `'adminLanguage'`: the admin UI language, then English.
 */
export type GuideLanguageSource = 'contentLocale' | 'adminLanguage'

/**
 * A text in several languages, or one text for all. Keys are language codes (`en`, `sk`, `cs`, …),
 * matched against the guide's language preference (see `GuideLanguageSource`); `en` is the last resort.
 */
export type Localized<T> = T | ({ en: T } & Partial<Record<string, T>>)

export type BuiltInChapterId = (typeof BUILT_IN_CHAPTER_IDS)[number]

/** Screenshots the built-in chapters show. Hosts can replace any of them with `options.figures`. */
export type FigureId =
  | 'dashboard'
  | 'list-view'
  | 'edit-blocks'
  | 'publish'
  | 'locale-switcher'
  | 'translations'
  | 'media'
  | 'seo'

export type GuideFigureSource = {
  /** Any URL the browser can load: `/guide/edit.webp`, an absolute URL, a data URL. */
  src: string
  alt?: Localized<string>
  width?: number
  height?: number
}

/* ── Primitive props: the contract a component library implements to restyle the guide ── */

export type GuideTocItem = { id: string; title: string }

export type GuideLayoutProps = {
  /** The page title. */
  title: string
  /** One or two sentences under the title. */
  intro?: string
  /** The rendered table of contents (the `Toc` primitive). */
  toc: ReactNode
  /** The chapters. */
  children: ReactNode
  /** The language the built-in chapters are rendered in (`guideLanguage`). */
  language: string
}

export type GuideTocProps = {
  /** Heading above the list ("Contents" / "Obsah"). */
  title: string
  items: GuideTocItem[]
}

export type GuideChapterProps = {
  /** Anchor id, used by the table of contents (`#pages`). */
  id: string
  title: string
  /** 1-based position on the page. */
  index: number
  children: ReactNode
}

export type GuideHeadingProps = {
  /** 3 for a section inside a chapter, 4 for a sub-section. Chapter titles are the Chapter primitive's job. */
  level: 3 | 4
  id?: string
  children: ReactNode
}

export type GuideCalloutTone = 'tip' | 'info' | 'warning'

export type GuideCalloutProps = {
  tone: GuideCalloutTone
  title?: string
  children: ReactNode
}

export type GuideStepsProps = {
  /** Each entry is one numbered step. */
  steps: ReactNode[]
}

export type GuideFigureProps = {
  src: string
  alt: string
  caption?: ReactNode
  width?: number
  height?: number
}

export type GuideKbdProps = {
  /** A key (`Ctrl`), a shortcut (`⌘S`) or a button label as it reads in the admin (`Publish changes`). */
  children: ReactNode
}

export type GuidePrimitiveProps = {
  Layout: GuideLayoutProps
  Toc: GuideTocProps
  Chapter: GuideChapterProps
  Heading: GuideHeadingProps
  Callout: GuideCalloutProps
  Steps: GuideStepsProps
  Figure: GuideFigureProps
  Kbd: GuideKbdProps
}

export type GuidePrimitiveName = keyof GuidePrimitiveProps

/** The primitives the chapters render through, after `options.components` overrides are applied. */
export type GuideUI = { [K in GuidePrimitiveName]: ComponentType<GuidePrimitiveProps[K]> }

/* ── What the generated "Your website" chapter reads from the Payload config ── */

export type SiteEntity = {
  slug: string
  label: string
  /** The admin nav group, when the entity has one. */
  group?: string
  drafts: boolean
  translated: boolean
  /** Has the SEO plugin's `meta` field. */
  seo: boolean
  upload: boolean
}

export type SiteInfo = {
  collections: SiteEntity[]
  globals: SiteEntity[]
  locales: { code: string; label: string }[]
  defaultLocale?: string
  translator: {
    enabled: boolean
    autoTranslate: boolean
    /** What a publish in the source language does to the other languages (the translator's `autoTranslateMode`). */
    mode: 'missing' | 'untranslated' | 'all'
    /** The translator's review view (`/admin/translations`) is on. */
    review: boolean
  }
  /** Slug of the auth collection the admin signs in with. */
  userCollection?: string
  /** A form-builder `forms` collection exists. */
  forms: boolean
  /** Form submissions (`form-submissions`) are readable in the admin. */
  formSubmissions: boolean
}

/* ── Chapters ── */

export type GuideRenderContext = {
  ui: GuideUI
  /** The admin UI language (`sk`, `en`, …), which Payload's own labels and `t` use. */
  language: string
  /**
   * The language the reader asked for, before any fallback: the selected content locale with
   * `language: 'contentLocale'`, the admin UI language with `'adminLanguage'`. The admin UI language
   * when the config is not localized.
   */
  requestedLanguage: string
  /**
   * Every language to try, best first (see `GuideLanguageSource`): `requestedLanguage` first, `'en'`
   * last, and a code with a region (`sk-SK`) followed by its base language (`sk`).
   */
  languages: string[]
  /** The first of `languages` the built-in chapters are written in. The page and its built-in chapters use it. */
  guideLanguage: GuideLanguage
  site: SiteInfo
  /** A screenshot by id: the host's from `options.figures`, else the bundled one. Undefined when neither exists. */
  figure: (id: FigureId) => { src: string; alt: string; width?: number; height?: number } | undefined
  /** The admin route, e.g. `/admin`, for links into the admin. */
  adminRoute: string
  /** Payload's own admin translations (`t('version:publishChanges')`), so button names match the admin exactly. */
  t: (key: string, vars?: Record<string, unknown>) => string
}

/**
 * Props of a chapter given as a component path: the same context a function chapter gets. `ui` holds
 * the primitives the page renders with, overrides included, so a host chapter matches the rest of
 * the page. The component is rendered on the server and must be a server component.
 */
export type GuideChapterContentProps = GuideRenderContext

export type GuideChapterContent =
  /** A component path in Payload's `path#Export` form, added to the import map. */
  | string
  /** Renders with the guide's primitives; runs on the server. */
  | ((context: GuideRenderContext) => ReactNode)
  /** A ready element. */
  | Exclude<ReactNode, string>

export type GuideChapterPosition =
  | 'start'
  | 'end'
  | { before: string }
  | { after: string }

export type GuideChapter = {
  /** Anchor id. A chapter with a built-in chapter's id replaces it in place. */
  id: string
  title: Localized<string>
  content: Localized<GuideChapterContent>
  /** Where a new chapter goes. Default `'end'`. Ignored when the chapter replaces a built-in one, unless given. */
  position?: GuideChapterPosition
}

/**
 * Public tokens, set as CSS custom properties on the guide's root (`.pg-guide`). Each key sets the
 * token named after it: `accent` → `--pg-accent`, `mutedText` → `--pg-muted-text`. `surface` also sets
 * `--pg-surface-muted` when `surfaceMuted` is not given. A value may be any CSS value, `var(--your-token)`
 * and `light-dark(…)` included.
 */
export type GuideTheme = {
  /** `--pg-accent`: links, the active table-of-contents entry, step numbers. */
  accent?: string
  /** `--pg-background`. */
  background?: string
  /** `--pg-text`: body text. */
  text?: string
  /** `--pg-muted-text`: secondary text, such as captions and the table of contents. */
  mutedText?: string
  /** `--pg-surface`: panels, callouts, figures. Without `surfaceMuted`, also `--pg-surface-muted`. */
  surface?: string
  /** `--pg-surface-muted`: the quieter panels, such as table heads and code chips. Default: `surface` if given, else the bundled colour. */
  surfaceMuted?: string
  /** `--pg-border`. */
  border?: string
  /** `--pg-radius`: corners of panels and figures, e.g. `12px`. */
  radius?: string
  /** `--pg-font`: font stack, e.g. `"Inter", system-ui, sans-serif`. Unset, the admin's font. */
  font?: string
}

/**
 * Which parts of the bundled stylesheet the page loads.
 * - `'all'`: tokens, chapter text rules and the default primitives' utilities;
 * - `'base'`: tokens and chapter text rules (`.guide-prose`, `.guide-table`, `.guide-muted`), for a
 *   preset that replaces every primitive and styles them itself;
 * - `'none'`: nothing; the preset styles the chapter text too.
 */
export type GuideStylesheet = 'all' | 'base' | 'none'

export type GuideOptions = {
  disabled?: boolean
  /**
   * What the guide's language follows. Default `'contentLocale'`: the locale selected in the
   * admin's locale switcher, then the default content locale, then the admin UI language, then
   * English. `'adminLanguage'`: the admin UI language, then English.
   */
  language?: GuideLanguageSource
  /** Admin view path. Default `/guide` (served at `/admin/guide`). */
  path?: `/${string}`
  /** Page title and nav link label. Default `{ en: 'Guide', sk: 'Návod' }`. */
  label?: Localized<string>
  /** Text under the page title. */
  intro?: Localized<string>
  /** Add a link to the admin nav. Default `true`. */
  navLink?: boolean
  /**
   * Turn built-in chapters on or off. `false` hides one, `true` shows it even when the site
   * doesn't use the feature (forms, translations). Left out, a chapter shows when it applies.
   */
  builtInChapters?: Partial<Record<BuiltInChapterId, boolean>>
  /** Host chapters. Same `id` as a built-in chapter replaces it. */
  chapters?: GuideChapter[]
  /** Replace bundled screenshots with the host's own. */
  figures?: Partial<Record<FigureId, GuideFigureSource>>
  /** Colour and shape tokens. */
  theme?: GuideTheme
  /** Parts of the bundled stylesheet to load. Default `'all'`. */
  stylesheet?: GuideStylesheet
  /** Component paths (`'@/components/guide#Callout'`) that replace the default primitives. */
  components?: Partial<Record<GuidePrimitiveName, string>>
}
