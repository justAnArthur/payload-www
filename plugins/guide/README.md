# @justanarthur/payload-plugin-guide

Adds an editor how-to page to the Payload admin, at `/admin/guide` by default. The page has
chapters shared by every site, a chapter generated from the site's own config, and the site's
own chapters, with a sticky table of contents on the right.

- **Built-in chapters, in Slovak and English.** The language follows the admin UI language and
  falls back to English. The chapters are: getting around the admin, your website (generated),
  pages and blocks, images and files, drafts and publishing, automatic translations, SEO,
  forms and inquiries, and users and passwords.
- **A "Your website" chapter read from the config.** It lists collections and globals (drafts,
  translated, SEO), the languages and the translator setup.
- **Chapters that don't apply are hidden.** For example, the translations chapter shows only
  when the translator plugin runs with more than one locale. Each built-in chapter can be
  turned off or replaced by its id.
- **Real screenshots of the demo admin ship in the package.** Signed-in users load them from
  `GET /api/guide/assets/:file`.
- **The look can be themed and replaced.** The default look uses
  [modo-ui](https://www.npmjs.com/package/@justanarthur/modo-ui) tokens, and its CSS is
  precompiled and scoped under `.pg-guide`. Set CSS variables through `theme`, or replace any
  of the 8 primitives with your own components.

Only signed-in admin users can open the page; others are redirected to the login.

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
  // The guide follows the admin language; add `sk` to get the Slovak text.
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
| `path` | `'/guide'` | Admin view path. |
| `label` | `{ en: 'Guide', sk: 'Návod' }` | Page title and nav link label. |
| `intro` | built-in | Text under the title. |
| `navLink` | `true` | Add a link to the admin nav. |
| `builtInChapters` | — | `{ forms: false }` hides a chapter; `true` shows it even when it doesn't apply. |
| `chapters` | `[]` | Host chapters, see below. |
| `figures` | — | Replace bundled screenshots: `{ dashboard: { src, alt?, width?, height? } }`. |
| `theme` | — | CSS variables, see below. |
| `components` | — | Replace primitives with component paths, see below. |

Text options take a string or `{ en, sk, ... }`. A missing language falls back to `en`.

The options are validated when the config builds. The build throws on an invalid `path`,
duplicate or malformed chapter ids, an unknown `position` anchor, an unknown primitive or
theme key, and theme values containing `;{}<>`.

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

- **A component path** such as `'@/components/guide/OurBlocks#OurBlocks'`. This is a server
  component and receives `GuideChapterContentProps`: `{ language, guideLanguage, site }`.
- **A function** `(ctx: GuideRenderContext) => ReactNode`. `ctx` carries:
  - `ui`: the primitives
  - `site`: the `SiteInfo`
  - `figure(id)`
  - `t`: Payload's admin translations
  - the language
- **A React element.**

A chapter with a built-in id (`basics`, `site`, `pages`, `media`, `publishing`, `translations`,
`seo`, `forms`, `users`) replaces that chapter in place, or at its `position` if it has one.

### Theme

| key | CSS variable |
|---|---|
| `accent` | `--brand` |
| `background` | `--background` |
| `text` | `--foreground` |
| `mutedText` | `--muted-foreground` |
| `surface` | `--card`, `--muted` |
| `border` | `--border` |
| `radius` | `--guide-radius` |
| `font` | `--guide-font` |

The variables are set on the `.pg-guide` root, so a host stylesheet can also target them there.
Dark mode follows the admin theme.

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
to the default.

## Exports

| entry | exports |
|---|---|
| `.` | `guidePlugin`, `readSiteInfo`, all types |
| `./types` | all types |
| `./rsc` | `GuideView` (registered by the plugin) |
| `./client` | `Toc`, `GuideNavLink` (registered by the plugin) |

## Screenshots

The bundled screenshots are captured from the `demo` app:

```bash
# demo running, seeded; see scripts/screenshots.ts for GUIDE_DEMO_* variables
bun run screenshots
```

This writes `assets/*.webp` and regenerates `src/generated/figures.ts` and
`src/generated/figureData.ts`. `bun run build` also runs `build:css`, which compiles the
UnoCSS styles into `src/generated/styles.ts`.
