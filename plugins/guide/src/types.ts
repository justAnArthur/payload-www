import type { ComponentType, ReactNode } from 'react'

/** Languages the built-in chapters are written in. Any other admin language falls back to English. */
export type GuideLanguage = 'en' | 'sk'

/** A text in several admin languages, or one text for all. Keys are admin language codes (`en`, `sk`, …). */
export type Localized<T> = T | ({ en: T } & Partial<Record<string, T>>)

export type BuiltInChapterId =
  | 'basics'
  | 'site'
  | 'pages'
  | 'media'
  | 'publishing'
  | 'translations'
  | 'seo'
  | 'forms'
  | 'users'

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
  /** The admin language the page is rendered in. */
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
  /** The admin language (`sk`, `en`, …). */
  language: string
  /** `language` when the built-in chapters are written in it, else `en`. */
  guideLanguage: GuideLanguage
  site: SiteInfo
  /** A screenshot by id: the host's from `options.figures`, else the bundled one. Undefined when neither exists. */
  figure: (id: FigureId) => { src: string; alt: string; width?: number; height?: number } | undefined
  /** The admin route, e.g. `/admin`, for links into the admin. */
  adminRoute: string
  /** Payload's own admin translations (`t('version:publishChanges')`), so button names match the admin exactly. */
  t: (key: string, vars?: Record<string, unknown>) => string
}

/** Props a host chapter given as a component path receives. Plain data only, so a client component works too. */
export type GuideChapterContentProps = {
  language: string
  guideLanguage: GuideLanguage
  site: SiteInfo
}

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

export type GuideTheme = {
  /** Links, the active table-of-contents entry, step numbers. */
  accent?: string
  background?: string
  /** Body text. */
  text?: string
  /** Secondary text: captions, the table of contents. */
  mutedText?: string
  /** Panels: callouts, figures, the code chips. */
  surface?: string
  border?: string
  /** Corner radius of panels and figures, e.g. `12px`. */
  radius?: string
  /** Font stack, e.g. `"Inter", system-ui, sans-serif`. */
  font?: string
}

export type GuideOptions = {
  disabled?: boolean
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
  /** Component paths (`'@/components/guide#Callout'`) that replace the default primitives. */
  components?: Partial<Record<GuidePrimitiveName, string>>
}
