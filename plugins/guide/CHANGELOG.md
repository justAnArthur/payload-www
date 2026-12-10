# Changelog

All notable changes to `@justanarthur/payload-plugin-guide` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- **Breaking:** the guide's language now follows the content locale selected in the admin instead of the
  admin UI language. It takes the first language it has texts for, in this order: the selected
  content locale (`req.locale`), the config's default content locale, the admin UI language,
  English. On a site with the content locales `sk` (default), `cs`, `de` and `en`, an editor
  with an English admin now gets the guide in Slovak for SK, CS and DE, and in English for EN.
  Switching the locale on the guide page renders it again in the new language. Sites without
  `localization` still follow the admin UI language. To keep the previous behaviour (the admin
  UI language, then English), set `language: 'adminLanguage'`.
- Host texts (`label`, `intro`, chapter titles and contents, figure `alt`s) follow the same
  order: each uses the first language in it that it has, else `en`. A region-tagged code
  (`sk-SK`, `en-US`) is tried as it is, then by its base language (`sk`, `en`).
- The host-chapter props keep their meaning: `ctx.language` is still the admin UI language and
  `ctx.guideLanguage` the language the page and the built-in chapters are in, which now follows
  the order above.
- The page's `lang` attribute and the `Layout` primitive's `language` prop are the guide's
  language (`guideLanguage`), not the admin UI language.

### Added

- `language` option: `'contentLocale'` (default) or `'adminLanguage'`, checked when the config
  builds.
- `ctx.requestedLanguage`, the language the reader asked for before any fallback (the selected
  content locale, or the admin UI language with `language: 'adminLanguage'`), and
  `ctx.languages`, the whole language order, best first, in the render context host chapters get.

- `useActiveId(ids)`, the table of contents' scroll-spy hook, is exported from
  `@justanarthur/payload-plugin-guide/client`, so a preset `Toc` can reuse it. The default `Toc`
  uses it too.
- `theme.surfaceMuted` sets `--pg-surface-muted` (table heads, code chips) on its own. Without
  it, `surface` still sets both tokens, as before.

### Fixed

- Built on `@justanarthur/modo-ui` 4. The public `--pg-*` tokens, `theme`, the primitives and
  the look are unchanged (before/after screenshots of the demo guide are pixel-identical with
  the default theme, light and dark, and with a theme that sets every token). The stylesheet
  drops modo-ui's global `@layer theme`: every token is already a `--pg-*` scoped to `.pg-guide`,
  and the layer would only merge a `theme` cascade layer into the host's layers. It declares
  `--pg-radius-box: 5px` as 3.x did, so a `Kbd` keeps its 5px corner on the admin's 13px root.

## [0.2.0] - 2026-12-10

### Added

- `guidePlugin(options)` adds an editor how-to page at `/admin/guide` and a link to it in the
  admin nav. The link navigates inside the admin without reloading it.
- Only admin users can open the page: users of the `admin.user` collection who pass its
  `access.admin`. Visitors without a user go to the login, and other users to the unauthorized
  page.
- Built-in chapters in Slovak and English, following the admin language:
  - getting around the admin
  - pages and blocks
  - images and files
  - drafts and publishing
  - automatic translations
  - SEO
  - forms
  - users
- A "Your website" chapter generated from the config. It lists only the collections and globals
  the reader can see and read.
- Each built-in chapter can be turned off or replaced. Host chapters are placed at a chosen
  position. Ids and anchors are checked when the config builds.
- Host chapters given as a component path get the full render context, including `ui`: the
  primitives the page uses, overrides included.
- Bundled screenshots of the demo admin, served from `/api/guide/assets/:file` to admin users
  only.
- `theme` sets the public `--pg-*` tokens. `components` replaces any of the 8 primitives; the
  prop types are exported from `./types`, and the default primitives from `./ui`.
- `stylesheet: 'all' | 'base' | 'none'` lets a preset load less of the bundled CSS.
- The bundled CSS declares only `--pg-*` properties, scopes every rule under `.pg-guide`, and
  resets nothing outside the default primitives' own utilities.
