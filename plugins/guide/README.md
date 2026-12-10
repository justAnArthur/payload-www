# @justanarthur/payload-plugin-guide

Adds an editor how-to page to the Payload admin, at `/admin/guide` by default. The page has
chapters shared by every site, a chapter generated from the site's own config, and the site's
own chapters, with a sticky table of contents on the right.

- **Built-in chapters, in Slovak and English.** The language follows the content locale
  selected in the admin, then the default content locale, then the admin UI language, then
  English (see [Language](#language)). The chapters are: getting around the admin, your website (generated),
  pages and blocks, images and files, drafts and publishing, automatic translations, SEO,
  forms and inquiries, and users and passwords.
- **A "Your website" chapter read from the config.** It lists collections and globals (drafts,
  translated, SEO), the languages and the translator setup.
- **Chapters that don't apply are hidden.** For example, the translations chapter shows only
  when the translator plugin runs with more than one locale. Each built-in chapter can be
  turned off or replaced by its id.
- **Real screenshots of the demo admin ship in the package.** Admin users load them from
  `GET /api/guide/assets/:file`.
- **The look can be themed and replaced.** The default look uses
  [modo-ui](https://www.npmjs.com/package/@justanarthur/modo-ui) tokens. Its CSS is
  precompiled, scoped under `.pg-guide`, and declares only `--pg-*` properties. Set the public
  tokens through `theme`, or replace any of the 8 primitives with your own components (see
  [Presets](#presets)).

Only admin users can open the page, by the same rule Payload uses for the rest of the admin: a
user of the `admin.user` collection who passes its `access.admin`. A visitor without a user is
sent to the login, and any other user to the unauthorized page. The "Your website" chapter lists
only the collections and globals the reader can see in the nav and read.

## Install

```bash
bun add @justanarthur/payload-plugin-guide
```

Peers: `payload`, `@payloadcms/next`, `@payloadcms/ui`, `@payloadcms/translations` (^3.85),
`next` (^16.2), `react` / `react-dom` (^19.2).

```ts
// payload.config.ts
import { guidePlugin } from '@justanarthur/payload-plugin-guide'
import { en } from '@payloadcms/translations/languages/en'
import { sk } from '@payloadcms/translations/languages/sk'

export default buildConfig({
  // The guide follows the selected content locale (see Language below). Add `sk` here too if
  // editors should also get the admin itself in Slovak.
  i18n: { supportedLanguages: { en, sk } },
  plugins: [
    guidePlugin({
      theme: { accent: 'oklch(0.62 0.17 155)', radius: '14px' },
      chapters: [
        {
          id: 'our-blocks',
          title: { en: 'Our blocks', sk: 'Naše bloky' },
          content: '@/components/guide/OurBlocks#OurBlocks',
          position: { after: 'pages' }
        }
      ]
    })
  ]
})
```

Then regenerate the import map. The plugin registers the view, the nav link and any host
component paths there:

```bash
bun payload generate:importmap
```

## Options

| option | default | |
|---|---|---|
| `disabled` | `false` | Skip the plugin. |
| `language` | `'contentLocale'` | What the guide's language follows: `'contentLocale'` or `'adminLanguage'`, see [Language](#language). |
| `path` | `'/guide'` | Admin view path. |
| `label` | `{ en: 'Guide', sk: 'Návod' }` | Page title and nav link label. |
| `intro` | built-in | Text under the title. |
| `navLink` | `true` | Add a link to the admin nav. |
| `builtInChapters` | — | `{ forms: false }` hides a chapter; `true` shows it even when it doesn't apply. |
| `chapters` | `[]` | Host chapters, see below. |
| `figures` | — | Replace bundled screenshots: `{ dashboard: { src, alt?, width?, height? } }`. |
| `theme` | — | CSS variables, see below. |
| `components` | — | Replace primitives with component paths, see below. |
| `stylesheet` | `'all'` | Parts of the bundled CSS to load: `'all'`, `'base'` or `'none'`, see [Presets](#presets). |

Text options take a string or `{ en, sk, ... }`. Each text uses the first language of the
[language order](#language) it has, else `en`.

The options are validated when the config builds. The build throws on:

- an invalid `path`
- malformed or duplicate chapter ids
- a `position` anchor that is not a built-in chapter or a chapter listed earlier
- an unknown `builtInChapters` id, primitive, theme key or `stylesheet` value
- theme values containing `;{}<>`

### Chapters

```ts
type GuideChapter = {
  id: string // lowercase, digits and dashes; becomes the anchor
  title: Localized<string>
  content: Localized<GuideChapterContent>
  position?: 'start' | 'end' | { before: string } | { after: string } // default 'end'
}
```

`content` can be one of three things:

- **A component path** such as `'@/components/guide/OurBlocks#OurBlocks'`. It must be a server
  component. Its props, `GuideChapterContentProps`, are the render context below.
- **A function** `(ctx: GuideRenderContext) => ReactNode`.
- **A React element.**

The render context carries:

- `ui`: the primitives the page renders with, **overrides included**
- `site`: the `SiteInfo`, limited to what the reader can see
- `figure(id)`: a bundled or host screenshot
- `t`: Payload's admin translations, e.g. `t('version:publishChanges')`
- `guideLanguage`: the language the page and the built-in chapters are in (`'sk'` or `'en'`)
- `language`: the admin UI language, which Payload's own labels and `t` use
- `requestedLanguage`: the language the reader asked for, before any fallback (the selected
  content locale, or the admin UI language with `language: 'adminLanguage'`)
- `languages`: the whole [language order](#language), best first, ending in `'en'`
- `adminRoute`

A chapter written in the built-in languages should switch on `guideLanguage`, so it matches the
rest of the page. A chapter with its own languages can pick from `languages`.

Host chapters should build on `ui` rather than import the default primitives, so they match the
rest of the page when a preset replaces them:

```tsx
import type { GuideChapterContentProps } from '@justanarthur/payload-plugin-guide/types'

export const OurBlocks = ({ guideLanguage, ui: { Callout, Steps } }: GuideChapterContentProps) => (
  <>
    <p>{guideLanguage === 'sk' ? 'Bloky tohto webu…' : 'The blocks on this site…'}</p>
    <Callout tone="tip">…</Callout>
  </>
)
```

A chapter with a built-in id (`basics`, `site`, `pages`, `media`, `publishing`, `translations`,
`seo`, `forms`, `users`) replaces that chapter in place, or at its `position` if it has one.
Positions are taken among all built-in chapters, so `{ after: 'media' }` keeps its place on a
site or for a reader without the media chapter.

### Language

The guide is about the content editors write, and its screenshots and examples usually show the
site's main language. So by default (`language: 'contentLocale'`) it takes the first language in
this order that it has texts for:

1. the content locale selected in the admin's locale switcher (`?locale=`, else the user's last
   choice, which is `req.locale` on the view);
2. the config's default content locale (`localization.defaultLocale`);
3. the admin UI language;
4. English.

A region-tagged code is tried as it is, then by its base language: a `sk-SK` locale gets the
Slovak chapters, `en-US` the English ones.

The built-in chapters exist in `sk` and `en`. On a site with the content locales `sk` (default),
`cs`, `de` and `en`, selecting SK or EN shows the guide in that language, and selecting CS or DE
shows it in Slovak, whatever the admin UI language. Switching the locale on the guide page
renders it again in the new language. Without `localization` in the config, the guide follows
the admin UI language.

The order applies to every text: the built-in chapters and the host's `label`, `intro`, chapter
titles and contents and figure `alt`s. A host text with a language the built-in chapters lack,
such as `{ en, sk, cs }`, shows its `cs` text when CS is selected.

This is a change from 0.3 and earlier, where the guide followed the admin UI language. Set
`language: 'adminLanguage'` to keep that behaviour: the admin UI language, then English.

Payload's own words stay in the admin UI language either way: the collection and global names in
"Your website" and button names from `t`, so they match what the editor sees in the admin. The
nav link label follows the admin UI language too.

### Theme

`theme` sets the public tokens on the `.pg-guide` root:

| key | token |
|---|---|
| `accent` | `--pg-accent` |
| `background` | `--pg-background` |
| `text` | `--pg-text` |
| `mutedText` | `--pg-muted-text` |
| `surface` | `--pg-surface`, and `--pg-surface-muted` when `surfaceMuted` is not given |
| `surfaceMuted` | `--pg-surface-muted`: table heads, code chips |
| `border` | `--pg-border` |
| `radius` | `--pg-radius` |
| `font` | `--pg-font` |

Without `surfaceMuted`, the muted surface follows `surface` when that is given, and keeps the
bundled colour when neither is. Values are any CSS value, so `var(--your-token)` and
`light-dark(…)` work. Dark mode follows the
admin theme. Every other `--pg-*` property in the bundled CSS is internal and may change.

### Replacing primitives

The chapters are built from 8 primitives:

- `Layout`
- `Toc`
- `Chapter`
- `Heading`
- `Callout`
- `Steps`
- `Figure`
- `Kbd`

Pass a component path for any of them:

```ts
guidePlugin({ components: { Callout: '@/components/guide/Callout#Callout' } })
```

```tsx
// src/components/guide/Callout.tsx
import type { GuideCalloutProps } from '@justanarthur/payload-plugin-guide/types'

export function Callout({ tone, title, children }: GuideCalloutProps) {
  return <aside data-tone={tone}>{title && <strong>{title}</strong>}{children}</aside>
}
```

The prop types are exported from `@justanarthur/payload-plugin-guide/types`:

- `GuideLayoutProps`
- `GuideTocProps`
- `GuideChapterProps`
- `GuideHeadingProps`
- `GuideCalloutProps`
- `GuideStepsProps`
- `GuideFigureProps`
- `GuideKbdProps`

If an overridden path is missing from the import map, the view throws instead of falling back
to the default. `@justanarthur/payload-plugin-guide/ui` exports the default primitives, for an
override that wraps one.

### Presets

A preset is a set of primitive overrides plus a theme, for example a package that renders the
guide with its own design system. The contract:

- **Scope.** Everything renders inside `div.pg-guide`. The bundled CSS declares only `--pg-*`
  custom properties, writes rules only under `.pg-guide`, and resets nothing (no `* { border }`
  or `box-sizing` rules), so a preset's components and tokens are left alone. Its `@property`
  registrations, which CSS makes global, are all `--pg-un-*`.
- **Tokens.** Read and set the public tokens above. Map them to your own tokens through
  `theme`, e.g. `theme: { accent: 'var(--primary)', surface: 'var(--card)' }`.
- **Primitives.** Implement the prop types from `./types`. Chapter anchors are the `id` on each
  `Chapter`. A `Toc` needs client-side scroll-spy: reuse the default `Toc`'s hook from
  `./client` in your own client component:

  ```tsx
  'use client'
  import { useActiveId } from '@justanarthur/payload-plugin-guide/client'
  import type { GuideTocProps } from '@justanarthur/payload-plugin-guide/types'

  export const Toc = ({ title, items }: GuideTocProps) => {
    const [activeId, setActiveId] = useActiveId(items.map(({ id }) => id))
    return (
      <nav aria-label={title}>
        {items.map(({ id, title }) => (
          <a aria-current={id === activeId ? 'location' : undefined} href={`#${id}`} key={id} onClick={() => setActiveId(id)}>
            {title}
          </a>
        ))}
      </nav>
    )
  }
  ```

  `useActiveId(ids)` returns `[activeId, setActiveId]`. The active id is the last section whose
  top has passed the upper third of the viewport, or the last one at the bottom of the page.
  Before the first scroll it is the first id. `setActiveId` marks an entry at once, e.g. on click.
- **Chapter text.** Built-in chapters write plain HTML (`p`, `ul`, `ol`, `strong`, `code`, `a`)
  inside the `Chapter` body, plus three classes: `.guide-prose` (set by the default `Chapter`
  on its body), `.guide-table` (a wrapper around a `table`) and `.guide-muted`.
- **`stylesheet`.**
  - `'all'` (default): tokens, chapter text rules and the default primitives' utilities.
  - `'base'`: tokens and chapter text rules only. Use it when the preset replaces every
    primitive. A replacement `Chapter` should put `className="guide-prose"` on its body, or
    style that text itself.
  - `'none'`: no bundled CSS. The preset styles the chapter text and the three classes.



## Exports

| entry | exports |
|---|---|
| `.` | `guidePlugin`, `readSiteInfo`, all types |
| `./types` | all types |
| `./rsc` | `GuideView` (registered by the plugin) |
| `./client` | `Toc`, `GuideNavLink` (registered by the plugin), `useActiveId` (scroll-spy hook for a preset `Toc`) |
| `./ui` | the default primitives: `Layout`, `Toc`, `Chapter`, `Heading`, `Callout`, `Steps`, `Figure`, `FigureSlot`, `Kbd` |

## Screenshots

The bundled screenshots are captured from the `demo` app:

```bash
# demo running, seeded; see scripts/screenshots.ts for GUIDE_DEMO_* variables
bun run screenshots
```

This writes `assets/*.webp` and regenerates `src/generated/figures.ts` and
`src/generated/figureData.ts`. `bun run build` also runs `build:css`, which compiles the
UnoCSS styles into `src/generated/styles.ts`. It fails if a rule leaves `.pg-guide` or a custom
property lacks the `--pg-` prefix.
