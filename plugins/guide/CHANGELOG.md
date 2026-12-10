# Changelog

All notable changes to `@justanarthur/payload-plugin-guide` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `guidePlugin(options)` adds an editor how-to page at `/admin/guide` and a link to it in the
  admin nav. Only signed-in users can open the page.
- Built-in chapters in Slovak and English, following the admin language:
  - getting around the admin
  - pages and blocks
  - images and files
  - drafts and publishing
  - automatic translations
  - SEO
  - forms
  - users
- A "Your website" chapter generated from the config.
- Each built-in chapter can be turned off or replaced, and host chapters are placed at a
  chosen position.
- Bundled screenshots of the demo admin, served to signed-in users from
  `/api/guide/assets/:file`.
- `theme` sets CSS variables, and `components` replaces any of the 8 primitives. The primitive
  prop types are exported from `./types`.
