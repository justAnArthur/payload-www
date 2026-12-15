# Changelog

All notable changes to `@justanarthur/payload-plugin-seo` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Security

- `POST /plugin-seo/generate` requires a user who can open the admin panel and answers 401 to
  anyone else. It had no check, so with `OPENAI_API_KEY` in the environment a stranger could send
  text to OpenAI on the site owner's account, or run the host's `generateSEO`.

### Fixed

- The `beforeChange` hooks of an enabled collection or global run again. The plugin replaced the
  whole array with its own hook, so every other one was silently dropped, `populatePublishedAt` of
  `@justanarthur/payload-www`'s pages and posts included. The plugin's hook now runs after them.

### Upgrading

- **Hooks that never ran start running.** Check the `beforeChange` hooks of every collection and
  global listed in the plugin's options, and move out any copy made to work around this.
- **Requires `@justanarthur/payload-www` 3.2.3 or later.** Up to 3.2.2 its `populatePublishedAt`
  resets `publishedAt` to the current time when an API update leaves the field out. The bug was
  hidden only because this plugin dropped the hook.
- **Fill in missing publication dates first.** `populatePublishedAt` did not run on pages and posts,
  so a published document may have no `publishedAt`, and its next save from the admin or the API
  would date it today. For each of the two collections (Postgres, default table names; check the
  rows with a `select` first):
  `update posts set published_at = created_at where published_at is null and _status = 'published';`
  and, since a save starts from the latest version,
  `update _posts_v set version_published_at = version_created_at where latest and version_published_at is null
  and parent_id in (select id from posts where _status = 'published');`

### Added

- `openaiApiKey: false` switches AI generation off whatever `OPENAI_API_KEY` holds.
- The `meta` field (SEO tab, Content / Social / Preview sub-tabs, every label, description and
  select option, the title and description length tips), the SEO tab the plugin adds, and the
  `metadata` and `llms` globals now follow the admin language through `plugin-seo:*` keys. They
  were hard-coded English. English text is unchanged; new keys come with `en` and `sk` texts.
  A language without a key (or one the plugin doesn't ship) shows the English text, as before,
  instead of the raw key.

### Changed

- Accepts `@justanarthur/payload-www` 4.

## [5.1.0] - 2026-12-10

### Added

- Slovak (`sk`) admin texts for every `plugin-seo` key. A test fails if `sk` (or `en`) lacks a
  key, if any language has a key `en` doesn't, or if a translation drops a `{{placeholder}}`.

### Changed

- The site metadata global's offer description and its LinkedIn example no longer name a
  specific client; the text is generic.

### Changed

- **Breaking:** a blank (empty or whitespace-only) `openaiApiKey` passed in options now throws
  when the config is built. It used to turn on the AI Generate button with an empty key, which
  failed only when an editor clicked it. Leave the option out to read `OPENAI_API_KEY` instead.

### Fixed

- A blank `OPENAI_API_KEY` counts as unset and keeps AI generation off, like a missing variable.
  Hosts no longer have to keep the variable unset rather than empty.

### Added

- `createLlmsGlobal()` in `./globals`: an opt-in `llms` global (site name, summary, details,
  per-collection section titles and exclusion, sections by URL path, excluded pages, extra markdown) read by
  `@justanarthur/payload-www`'s `/llms.txt` routes. Not registered by default; adding it is a
  schema change that needs a migration.

### Fixed

- `next` is now a peer dependency (`^16.2.6`, the range `@justanarthur/payload-www` uses).
  The `./opengraph-image` route imports `next/og` at runtime, and the plugin reaches
  `next/cache` through `@justanarthur/payload-www/metadata`, but the manifest never
  declared `next`, so it only resolved when the host happened to hoist it.

## [4.1.0] - 2026-09-16

### Changed

- `CreateSiteDefaultsArgs.config` and `RootJsonLdProps.config` widened from
  `Promise<SanitizedConfig>` to `SanitizedConfig | Promise<SanitizedConfig>`. Permissive
  widening — existing callers passing `Promise<SanitizedConfig>` continue to work; callers
  that already hold a resolved `SanitizedConfig` no longer have to wrap it in
  `Promise.resolve(...)`. Matches the union already accepted by `seedPayloadCache`. This
  also unblocks TypeScript's structural comparison in `payload-www`'s
  `createCollectionPageExports` / `createRootLayoutExports`, where the deep recursion of
  Payload's `SanitizedConfig` was tripping TS2321 (`Excessive stack depth comparing types`)
  when both sides of the comparison walked `Promise<SanitizedConfig>`. Compiled JavaScript
  output is unchanged from 4.0.1.
