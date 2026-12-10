# Changelog

All notable changes to `@justanarthur/payload-plugin-guide` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `useActiveId(ids)`, the table of contents' scroll-spy hook, is exported from
  `@justanarthur/payload-plugin-guide/client`, so a preset `Toc` can reuse it. The default `Toc`
  uses it too.
- `theme.surfaceMuted` sets `--pg-surface-muted` (table heads, code chips) on its own. Without
  it, `surface` still sets both tokens, as before.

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
