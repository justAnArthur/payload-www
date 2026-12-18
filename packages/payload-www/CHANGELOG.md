# Changelog

All notable changes to `@justanarthur/payload-www` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- **Breaking:** `queryGlobal` (and `queryDoc({ globalSlug })`) gives `null` for a global with drafts
  that isn't published, unless `draft` is set. It skipped the published check the document getters
  make, so a header, footer or settings global stayed on the site after it was unpublished. It
  still skips the global's read access: settings globals closed to the API (`metadata`, `llms`) are
  read as before, and so is every global without drafts.
- `HeaderPage` and `FooterPage` render without links when their global isn't published.

### Known limits

- A global unpublished while it has draft changes that were never published can stay on the site until it is
  next published or its cache entry expires: `@pro-laico/payload-revalidate` (0.8.5 to 0.8.8) compares
  the new status with the latest version's, sees a draft follow a draft, and refreshes only the draft
  tag. The fix belongs there. To take such a global down at once, publish it, then unpublish it.

### Upgrading to 4.0

- **Publish every global with drafts before upgrading, `header` and `footer` included.** A site that
  filled them with `payload.updateGlobal` and no `_status` has them stored as drafts. They show
  today and disappear with this version. Check each site:
  `curl https://<site>/api/globals/header?depth=0` answers `{}` for one that isn't published, or in
  Postgres `select _status from header;`. Press **Publish changes** in the admin for each, and add
  `_status: 'published'` to every `updateGlobal` call that should stay live (seeds, scripts, MCP):
  without it the global takes the status of its latest version, which can be a draft.
- **Header and footer components get `data: null`** while their global isn't published, as the return
  type of `queryGlobal` already says. `localesFromGlobal` then uses the static routing.

### Fixed

- `populatePublishedAt` dates a document when it is published, not when it is first saved as a
  draft. The admin autosaves drafts, so an article written on the 1st and published on the 20th
  showed and sorted as the 1st. A date set by hand is kept. A draft published without a request
  (Payload's scheduled publishing, the local API) is dated too; a document an import or a seed
  saves as published without a date stays undated, as before.
- `populatePublishedAt` keeps the stored `publishedAt` when an API update leaves the field out. It
  looked only at the request, so a `PATCH` of the title alone moved the publication date to now.
  `@justanarthur/payload-plugin-seo` up to 5.2.1 dropped this hook on pages and posts, which hid
  it: upgrade both together.
- Links made of a plain label and URL keep their URL in the Markdown pages and `llms-full.txt`.
  Only a `link()` group printed as `[label](url)`, so an array of `{ label, url }` rows (buttons,
  profiles) printed its labels and lost the addresses.
  - An array row prints as a link when its `label` and `url` are single text fields and it holds
    nothing else but a `reference` relationship, `type` and `appearance` selects or radios and a
    `newTab` checkbox. A row with any other field, e.g. a card with a text, prints as before.
  - A `{ label, url }` group without `link()`'s `type` field, which also lost its URL, prints as a
    link too. Groups are still recognised by their field names alone, and a group with a `type` of
    its own, e.g. `github`, still prints without its address.
- A link is read only from the fields that are shown. `link()` groups ignored `markdown: false`,
  `admin.hidden`, `admin.disabled` and `admin.condition` on their own fields, so a label, URL or
  reference the host had left out was printed anyway.
- A link that points nowhere prints its fields one by one instead of its label alone, so an address
  without a scheme (`docs.example.com/start`) and a rich text label are no longer lost.

## [3.2.1] - 2026-12-10

### Fixed

- A page without a slug in a locale is no longer treated as that locale's home page. On a site
  whose default locale is `sk`, every page written only in English (no `sk` slug) got `/` as its
  `sk` URL, so the sitemap listed `/` once per such page, their hreflang alternates and
  `x-default` pointed at the home page, and `llms.txt` linked them there. Only the home page, the
  document storing an empty slug, now lives at a locale root:
  - The new `queryHomeDocs` (one cached read per collection, drafts included in draft mode) names
    the document served at each locale root: the one storing `''` in that locale, else the one
    storing `''` in payload's default locale, else the lowest id. Several documents storing `''`
    are logged as a warning. It is tagged with a new `slugs` list scope, declared on every
    collection with a `slug` field, that busts only when a document joins or leaves the collection
    or a slug changes. Page metadata reads it only for a page missing a slug in some served
    locale, so an edit to one page doesn't refresh every other page.
  - `buildLocalizedPaths` gives a document a path only in the locales it has a slug in, plus the
    locale roots that serve it.
  - `buildAlternates` returns no `canonical` for a locale the document isn't in, instead of the
    locale root or the collection listing.
  - `listDocs` (sitemap, `llms.txt`) leaves out documents without a slug in the listed locale, the
    default locale included, and `generateMetadata` returns no metadata for one.
  - `generateSitemap` lists a document missing from the default locale at its own URL
    (`/en/careers`) instead of at `/`, and its alternates name only the locales it is in.
  - `queryDocBySlug` for the empty slug in a locale the home page stores no slug for serves the
    home page `queryHomeDocs` picks. It used to take any document with a `null` slug there, which
    could be a page missing from that locale.

### Changed

- `generateSitemap` lists one entry per page per locale it has a page in (`/`, `/en`, `/o-nas`,
  `/en/about`), each with the same alternates (every locale of the page and `x-default`), as Google
  asks for localized sitemaps. It listed only default-locale URLs, so `/en` and other localized
  URLs appeared only as alternates. It still makes one listing read, in the default locale. The
  entries' `alternates` carry `languages` only; the unused `canonical` is gone.

### Upgrading

- **The home page must store an empty slug.** A document is the home page only if its slug is
  `''` in at least one locale; a `null` slug no longer makes it one. If no document stores `''`
  (data imported with `null`), nothing is served at `/` and the sitemap logs
  `no document stores an empty slug`. Check each site before upgrading (Postgres):
  `select _parent_id, _locale from pages_locales where slug = '';` must return the home page.
  If it returns nothing, set the home page's slug to empty in the admin.
- **The sitemap grows** to one entry per page per served locale. Nothing to change in the host.

## [3.2.0] - 2026-12-10

A minor release: no API or type changes, but a read that fails now fails the render instead of
quietly giving `null`, and a misspelled global slug now throws. See **Upgrading** below.

### Changed

- A failed database read is no longer cached as "no document" for weeks. `queryGlobal` caught
  every error, logged a warning and returned `null` from inside its `'use cache'` scope
  (`cacheLife('weeks')`), so one hiccup (an exhausted pool, a timeout, a blocked IP) cached a
  missing `header`, `footer`, `site`, `system-routes` or settings global until an editor saved it,
  and every page rendered without its header and footer or with default settings. Every query
  getter now returns `null` only for a document that is really absent (payload's `NotFound`, or
  `Forbidden` where the read is public) and lets any other error reject. Next does not cache a
  rejected `'use cache'` entry, so the next render reads again.

### Fixed

- `seedPayloadCache` no longer keeps a failed start forever. When `getPayload` rejected (database
  down at boot), every later read rethrew that rejection until the process restarted. Now the
  failed start answers reads with its error for `SEED_RETRY_COOLDOWN_MS` (10 s) without opening
  a connection, then the next read connects again. Reads that arrive together share one attempt,
  so an outage costs each instance at most one connection attempt per 10 s: some database hosts
  block an IP that opens many failed connections.

### Upgrading

- **A failed read fails the render.** A page that used to render with an empty header, footer or
  settings global during a database outage now errors. A prerendered or ISR page keeps serving its
  last good version; a dynamic render shows the route's error boundary (`error.tsx`), so give
  routes one if they don't have it. A missing document still gives `null`, and pages still 404.
- **A global slug the config doesn't have throws.** `queryGlobal({ globalSlug })` and
  `localesFromGlobal({ globalSlug })` with a slug that isn't in `config.globals` (a typo, or a
  global removed from the config) now throw payload's "The global with slug … can't be found"
  instead of giving `null`, which made `localesFromGlobal` fall back to the static routing. Fix
  the slug, or drop the resolver if the global is gone.
- **During an outage at boot,** reads fail for up to 10 s after each failed connection attempt
  instead of retrying on every read.

## [3.1.1] - 2026-12-10

**3.0.1 and 3.1.0 were tagged but never published to npm**: `prepublishOnly` failed in the
publish job (see the publishing fix below). 3.1.1 is the first version published after 3.0.0 and
includes the seed fix tagged as 3.0.1 and the `link({ skipUrlTranslation })` option tagged as
3.1.0.

### Added

- `link({ skipUrlTranslation })` marks a custom link's URL with `custom.translator.skip`, for URLs
  that differ per locale. Off by default (tagged as 3.1.0, not published).

### Fixed

- Publishing: `test:dist`, which `prepublishOnly` runs after the build, first builds the workspace
  packages this one imports (`build:deps`: the seo, translator and imagehash plugins, read from
  `dependencies` / `peerDependencies`). The publish job builds only the package it publishes, so
  the built `dist/metadata.js` could not resolve `@justanarthur/payload-plugin-seo/root-jsonld` and
  the 3.0.1 and 3.1.0 publishes failed.
- One `seedPayloadCache({ config })` call now seeds the query getters of every subpath, so a module
  that seeds the cache no longer depends on which route a build worker rendered first. The
  subpaths (`/metadata`, `/render-pages`, `/sitemap`, `/collections`, `/pages`) were bundled
  without code splitting, so each held its own copy of the query cache: a seed through `/metadata`
  left `/render-pages`, which doesn't export `seedPayloadCache`, unseeded. Only the layout and page
  factories seeded that copy, so `localesFromGlobal` in a module rendered without them
  (`app/global-not-found.tsx`) threw "seedPayloadCache must be called" unless another route had
  run a factory in the same worker first, and `next build` failed on `/_not-found` about one run
  in three. The build now splits shared code into `dist/shared/`, so the cache exists once. Hosts
  that call `seedPayloadCache` from several subpaths can keep doing so (later calls are no-ops) or
  call it once. The unseeded error names the modules that must seed it themselves.

## [3.0.0] - 2026-12-10

Also collects the changes released in 2.2.1 – 2.9.5, which were not recorded per version.

### Breaking changes

- `createCollectionPageExports` now defaults `suspense` to `false` and renders the document
  inline, without a `<Suspense>` boundary. Before, React's server renderer moved even a
  *finished* document out of place: it counts the HTML already flushed, starting with the shell
  (the layout), and outlines a completed boundary over 500 bytes once that count plus the
  boundary passes `progressiveChunkSize` (12800 bytes, which Next does not change). A large
  document, or a heavy layout with a small one, was sent as an empty `<template id="B:0">` in the
  shell, with its content after the layout's footer in `<div hidden id="S:0">`, swapped in by an
  inline script. This applied to prerendered and cached pages too, so crawlers, AI agents and
  validators that don't run JS saw an empty `<main>` and the page's `<h1>` after the footer.

  What to do when upgrading:
  - **Documents that read request-time data** (cookies, headers, uncached fetches) and should
    stream behind a fallback: pass `suspense: true`. Without a boundary that data blocks the
    route until it resolves, and under `cacheComponents` the build fails for a route that reads
    it outside a `<Suspense>` (unless the route sets `instant = false`).
  - **`fallback` now needs `suspense: true`.** `CreateCollectionPageExportsDeps` is a union, so
    passing `fallback` without `suspense: true` is a type error instead of being silently
    ignored. Drop `fallback`, or pass `suspense: true` with it. acadsys-www passes
    `fallback: pageFallback` without `suspense` in `src/app/(frontend)/[locale]/[[...slug]]/page.tsx`
    and `src/app/(frontend)/[locale]/posts/[...slug]/page.tsx`, and must change when it upgrades.
  - Hosts that already pass `suspense: false` (uteg-www, infinity-forwarding-www) need no change.
    camasys-web uses the default and gets inline pages.

### Changed

- **Migration needed** after upgrading `@justanarthur/payload-plugin-translator` to 5.0.0, for
  hosts that pass
  `defaultPluginsConfigs.translator` with `autoTranslate: false` to `createWWWConfig` and keep
  `review` on (its default). The translator now registers its jobs for the review view, which
  adds Payload's `payload-jobs` collection: on postgres and sqlite run `payload migrate:create`
  and apply the migration (new `payload_jobs` and `payload_jobs_log` tables and their enums).
  MongoDB needs none. Such a host also needs a job runner (a cron on `/api/payload-jobs/run` or
  `jobs.autoRun`) and must not set `jobs.deleteJobOnComplete: true`; see the translator README.
- **Migration needed** after upgrading `@justanarthur/payload-plugin-translator` to 5.0.0, for
  every host with the translator's `review` on (its default): the hidden `translation-status`
  collection gains a `failure` field, where a translate job records why it could not save a
  locale (e.g. a slug clash). On postgres and sqlite run `payload migrate:create` and apply the
  migration (a new `failure` column on `translation_status`); one migration covers it and the
  jobs tables above. MongoDB needs none.
- The `@justanarthur/payload-plugin-translator` peer accepts `^3.3.1 || ^4.0.0 || ^5.0.0`.
  Translator 5 throws at startup when the host sets `jobs.deleteJobOnComplete: true` while its
  review view or auto-translate is on; nothing else in it needs a host change beyond the
  migrations above.

- `createWWWConfig` no longer passes `OPENAI_API_KEY` to the SEO plugin as `openaiApiKey`; the
  plugin reads the variable itself. With `@justanarthur/payload-plugin-seo` 5, a blank
  `OPENAI_API_KEY` keeps AI generation off instead of reaching the plugin as a blank option,
  which it rejects. The SEO plugin peer accepts `^4.1.1 || ^5.0.0`.
- `createWWWConfig` adds the OpenAI translator resolver only when `OPENAI_API_KEY` is set and
  non-blank, instead of passing `process.env.OPENAI_API_KEY!` whatever its value. Without a key
  the translator has no resolver, and a translation run fails saying so. The translator peer
  accepts `^3.3.1 || ^4.0.0`.
- The `@justanarthur/payload-imagehash-plugin` peer accepts `^3.3.0 || ^4.0.0`. Version 4 needs
  `sharp@>=0.35.3` in the host; nothing else about the plugin changed.

### Added

- `createMarkdownFromCollections` in `./sitemap`: a route handler that answers with one page's
  content as Markdown (or a Markdown 404) for agents sending `Accept: text/markdown`; the host's
  proxy rewrites those requests to it. `renderMarkdownPage` renders the body on its own.
- `generateSitemap.findDoc(pathname)`: the document served at a URL, by one slug lookup, and
  `generateSitemap.pathPrefix`.
- `suspense: false` on `createCollectionPageExports`: renders the document without its streaming
  boundary, so a prerendered page's `<h1>` comes before the layout's footer in the HTML.
- Markdown output (`/llms-full.txt` and Markdown pages) prints `link()` groups as `[label](url)`,
  and leaves out fields and blocks marked `custom: { '@justanarthur/payload-www': { markdown: false } }`.
  `createLinkResolver` is exported for hosts.

- `createLlmsTxtFromCollections` and `createLlmsFullTxtFromCollections` in `./sitemap`: route
  handlers for [`/llms.txt`](https://llmstxt.org) and `/llms-full.txt`, built from the same
  `generateSitemap` functions as the sitemap index. Section titles, sections by URL path
  (`pathSections`), exclusions, locale and an
  extra markdown section are options; the opt-in `llms` global from
  `@justanarthur/payload-plugin-seo/globals` overrides them. `llms-full.txt` inlines each page's
  content as markdown (lexical rich text via `convertLexicalToMarkdown`, blocks walked by schema,
  `serializeBlock` to override one block type).
- `generateSitemap` carries `collectionSlug`, `payloadConfig`, `getRouting` and
  `listDocs(locale?)`, the per-document listing the sitemap and llms.txt share.

- `resolveLocales` on `createCollectionPageExports` and `createRootLayoutExports`: narrows the
  static `routing` (the superset in Payload's `localization`) to the locales one deployment serves,
  read at runtime. Other locales 404 and drop out of static params, hreflang alternates,
  canonicals and the sitemap; the served default gets no prefix under `as-needed`. Without it
  nothing changes.
- `localesFromGlobal({ globalSlug })`, a cached, tagged resolver reading `enabledLocales` and
  `defaultLocale` off a settings global; `resolveRouting` and `narrowRouting` for host code.
- `linkHref(link, { locale, routing })` resolves a `link()` value to a locale-prefixed href, and
  `buildLocalizedPath` is exported. Render modules get `locale` and `routing` as props.

### Fixed

- `linkHref` returned `/` (the home page) for an internal link whose target has no slug in the
  rendered locale, i.e. a page or post that isn't on that locale's site. It now returns `undefined`,
  like any link that points nowhere, so `HeaderPage` and `FooterPage` fall back as they do for an
  unpopulated reference and a host can hide the link. A slug of `''` is still the index page.

- `payload-www generate:async-importmap` loads the app's `.env` files before it imports the
  Payload config, with Payload's own `loadEnv` (from the directory it runs in, like the `payload`
  CLI). A config that validates its env at import time no longer fails unless the env is
  exported by hand. Variables already set in the process win over the files.
- `localePrefix: 'always'` paths start with `/` (`/en/about`, was `en/about`).
- The default `HeaderPage` / `FooterPage` link to the referenced doc of a multi-collection link,
  in the current locale and with nested slugs as paths, instead of `#` or the stored slug.

### Added

- `slugField({ useAsTitle, nested })` locks the slug to the title. The admin field shows a
  Lock / Unlock button. Locked, the slug follows the title as you type; unlocked, you type it.
  The lock is a hidden, localized `slugLock` checkbox, so a host adding it needs a migration.
  `createWWWCollectionGlobal` links the slug to its `useAsTitle` and takes `nestedSlugs`.
- Pages slugs nest: `/` nests like `_`, a title like `Products / Rental` generates
  `products_rental`, and any other title replaces only the last segment, so a nested page keeps
  its parent.
- `formatSlug`, `formatSlugSegment`, `generateSlug`, `slugFromTitle` and `slugParent` from
  `/fields`, for migrations that backfill slugs the same way the field does.

### Changed

- Slugs are transliterated rather than stripped: `Prenájom` becomes `prenajom`, not `prenjom`.
  A slug that already passes validation is never rewritten, so live URLs don't move.

### Added

- `createCollectionPageExports` takes `prerenderLocales`: the locales whose documents
  `generateStaticParams` prerenders at build. The rest render on their first request and cache
  from there, tagged as usual. A large multilingual collection can prerender its main locale
  only, so the build stays short. It defaults to every locale.

### Changed

- Every collection gets a `content` list scope over all its top-level fields, declared by
  `createWWWConfig` alongside any scopes the host passes, and `queryDocs` tags it by default.
  Any real edit to a doc now refreshes every listing of its collection, so a moved date or
  category reorders an archive without the host declaring sort or filter fields. Saves that
  change nothing and draft saves leave listings alone; `list` still selects a narrower scope.

### Added

- `queryDocs` (`@justanarthur/payload-www/metadata`): a cached `where` / `sort` / `limit` / `page`
  read for listings and archives. It tags list membership, so creating, publishing, unpublishing
  or deleting a doc busts it, and every returned doc plus whatever is populated into it, so an
  edit to a listed post, its category or its image busts it too. A `list` option ties the read
  to a list scope declared on the revalidate plugin, so edits to the fields it sorts or filters
  on bust it as well. A raw `payload.find` inside `'use cache'` carries no tags, and a new post
  never reached the listing until the cache expired.

### Fixed

- `defaultPluginsConfigs.revalidate` is applied. It was typed but ignored, so a host could not
  declare list scopes, rules or a prefix; it now takes `RevalidatePluginOptions` (or a function
  of them), and `false` disables the plugin.

- Media renders again. Every document on the render path is fetched through the
  `@pro-laico/payload-revalidate` finders, which fall back to `depth: 0`, so `fetchDoc` in
  `createCollectionPageExports` and the `header` / `footer` reads in `createRootLayoutExports`
  handed render components a bare id for every upload and relationship field — a media block,
  hero image or post image had nothing to render and the page came back with only static
  assets. The document queries (`queryDocBySlug`, `queryDocByID`, `queryGlobal`) now default to
  `depth: 2`, Payload's own default and what 1.x rendered with. `createCollectionPageExports`
  and `createRootLayoutExports` take a `depth` option to override it. Enumeration stays shallow:
  `queryAllDocs` reads at `depth: 0` and `queryAllLocaleSlugs` still selects the slug field
  alone, so `generateStaticParams` and `generateSitemap` pay nothing for this. The finders'
  bake-in walk is on by default, so a populated document contributes a `doc` tag per embedded
  document and an edit to embedded media busts the page's cache entry.
- Index documents prerender again. `generateStaticParams` from `createCollectionPageExports`
  dropped every document with an empty slug, so the locale roots an optional catch-all route
  serves (`/en`, `/sk`, …) never reached `prerender-manifest.json` and every visit to the site
  root rendered on demand — on Vercel a hard failure, since 2.2.7 looks the document up before
  the shell. A `catch-all` shape now also enumerates `{ locale, slug: [] }`, once per locale,
  for the document `queryDocBySlug` would serve there. A required `[slug]` route still skips
  empty-slug documents, since it has no path for them. `queryDocBySlug` also resolves an empty
  slug against a `null` column, so a locale that was never given a slug still finds its index
  document; a stored `''` still wins.
- `queryAllDocs`, and with it `generateSitemap` and `generateStaticParams` from
  `createCollectionPageExports`, returns every document again. It passed no limit to
  `findIds`, so Payload's default `limit: 10` applied, and sitemaps and prerendered paths
  stopped at 10 documents per collection and locale.
- Unknown slugs return HTTP 404 again under `cacheComponents`. The page looked up the
  document and called `notFound()` inside its Suspense boundary. By then the shell had
  already streamed with status 200, so Next could only add `noindex`, a soft 404. The lookup
  now runs before the boundary. Slugs from `generateStaticParams` still prerender. Next
  serves any other slug as a blocking render, so a missing document gets a real 404 and a
  document published after the build renders on its first request. The `fallback` dep now
  wraps only the rendered document. Add `export const instant = false` next to the page
  exports to tell Next's dev-time instant validation that the route blocks on purpose.
  With `partialPrefetching: true`, Next still serves the layout shell for slugs it did not
  prerender, so those slugs still get a soft 404.
- `generateStaticParams` from `createCollectionPageExports` now accepts the plain params
  object Next passes it. It was typed with `NextPageProps`, whose `params` is a `Promise`, so
  every page that re-exported it failed `tsc` against Next's generated route validator
  (TS2344, "Types of property 'params' are incompatible"). Its `params` now takes the plain
  object or a promise of it, and pages no longer need a cast.
- Draft-only documents are no longer public. In 2.x, the cached query getters called the
  `@pro-laico/payload-revalidate` finders without `overrideAccess`, so the Local API default
  of `true` skipped the collection's read access. A document that was never published
  therefore rendered with a 200 and showed up in `generateStaticParams`, sitemaps and hreflang
  alternates. The 1.x behaviour is back: public reads (`queryDocBySlug`, `queryDocByID`
  without `draft`, `queryAllDocs`, `queryAllLocaleSlugs`) pass `overrideAccess: false`, so
  `authenticatedOrPublished` filters them to published documents. Draft reads keep
  `overrideAccess: true`. `queryGlobal` still skips access, as it did in 1.x.
- `next` is no longer a runtime dependency, only a peer (`^16.2.6`). It was also pinned in
  `dependencies` at `16.3.4`, so a host on a different Next version installed a second copy
  under the lib, and `next/cache` in the query helpers could run against a different Next
  instance than the app.
- `@payloadcms/next` is no longer a runtime dependency, only a peer (`^3.85.0`). The
  `3.88.0` pin in `dependencies` gave a host on any other Payload version a second copy
  next to its own, while Payload requires every `@payloadcms/*` package at the version of
  `payload`.
- `@payloadcms/richtext-lexical`, `@payloadcms/live-preview-react` and `next-intl` are no
  longer runtime dependencies either, only peers (`^3.85.0`, `^3.85.0`, `^4.0.0`). The
  pinned copies could split from the host's. For `next-intl` that means the lib's
  `NextIntlClientProvider` and `setRequestLocale` no longer share the app's request config.

### Changed

- Requires `@justanarthur/payload-plugin-translator` `^3.3.1`, which stops concurrent
  translate jobs from writing one locale's translations into another locale's rows (the
  default-locale document could end up holding another language's titles and slugs after a
  bulk translation run) and refuses to translate into the default locale altogether.
- `@payloadcms/plugin-mcp` is now a peer (`^3.85.0`) instead of a `3.88.0` dependency.
  `createWWWConfig` and the `./mcp` subpath import it, and it peers on `payload` at its own
  exact version, so the pinned copy clashed with any host not on Payload 3.88.0. Hosts
  that don't list it yet must add it at their `payload` version.
- Requires `@justanarthur/payload-plugin-seo` `^4.1.1`, which declares `next` as a peer
  instead of resolving it by accident of hoisting.

## [2.2.0] - 2026-09-16

### Changed

- Consumes the widened `SanitizedConfig | Promise<SanitizedConfig>` config argument on
  `@justanarthur/payload-plugin-seo`'s `createSiteDefaults` / `RootJsonLdProps`. Compiled
  output is unchanged from 2.1.0; this is a version bump for the seo minor that ships in
  the same release.

## [2.0.0] - 2026-09-15

### Breaking changes

- `createCollectionPageExports` / `createRootLayoutExports` take `_payloadConfig` instead of
  `config`, and seed the cache themselves.
- `@pro-laico/core` and `@pro-laico/payload-revalidate` are required peer dependencies.
- `cacheComponents: true` is required in the host's `next.config.ts`.
- The `@justanarthur/payload-www/cache-keys` subpath is gone, along with `safeCacheTag` and
  the seven `create*CacheKey` helpers.
- `createWWWCollectionGlobal` no longer installs revalidation hooks.
- Peer ranges move to Next 16.3 / React 19.2 / Payload 3.88 / next-intl 4.14, and
  `@justanarthur/payload-plugin-seo` to `^4.0.0`.

### Added

- **`pagePathPrefix` can be localized.** It now accepts a `Record<locale, string>` alongside
  the existing `string`, so a host serving localized routes (`/posts/x` in English,
  `/sk/prispevky/x` in Slovak) gets canonical and hreflang URLs that match the URLs it
  actually serves, instead of the default-locale segment for every locale. Locales missing
  from the record fall back to `routing.defaultLocale`, and the sitemap *index* route
  (`/<prefix>/sitemap.xml`) keeps using the default locale's segment because it addresses a
  route rather than a page. Passing a plain string behaves exactly as before.

- **Caching via `@pro-laico/core` + `@pro-laico/payload-revalidate`.** Both packages are
  peer deps of `@justanarthur/payload-www` (resolved through `peerDependencies`, not `file:`
  links — install at the workspace root with `bun install`). The lib's cached query getters
  wrap the pro-laico finders (`findDoc`, `findGlobal`, `findIds`, `findDocByID`), so the
  tags the revalidation plugin reads match the tags the lib emits — hand-spelling tags
  silently no-ops.
- **`queryDocBySlug`, `queryGlobal`, `queryAllDocs`, `queryAllLocaleSlugs`, `queryDocByID`**
  are now `'use cache'` + `cacheLife('weeks')` scopes (Next 16 cacheComponents, 5 m stale /
  1 w revalidate / 30 d expire via the built-in `'weeks'` profile). Exported from
  `@justanarthur/payload-www/metadata`. `depth` defaults to `0` (relations stay as ids) —
  hosts that need populated relations pass `depth` explicitly.
- **`seedPayloadCache({ config })`** — singleton seed that initializes the pro-laico cache
  helpers from the host's Payload config. Hosts call it once per process before any query
  getter fires. `createCollectionPageExports` and `createRootLayoutExports` call it
  automatically; custom layouts call it directly.
- **`tagsFor` re-exported from `@justanarthur/payload-www/metadata`** (passthrough of
  `@pro-laico/payload-revalidate#tagsFor`) so hosts can build manual cache keys without
  importing the peer directly.
- **`generateStaticParams` now returns every (locale, slug) pair across `routing.locales`**
  (was: default-locale-only). Each pair is statically pre-rendered; Next 16's static shell
  can build it without depending on the layout's locale fan-out.
- **SEO plugin routes its fetches through the lib's cached getters.** `createSiteDefaults`
  (site-wide SEO defaults) and `RootJsonLd` (Organization / WebSite JSON-LD) in
  `@justanarthur/payload-plugin-seo` now call `seedPayloadCache` once and read through the
  lib's `'use cache'` getters instead of issuing their own Payload lookups.
- **`createWWWCollectionGlobal` accepts an optional `useAsTitle`.** Pages and Posts pass
  `'title'`, so the admin list shows the document title instead of its id, and — only for
  `'title'` — sets `defaultColumns` to `[title, slug, publishedAt]`. Collections that omit
  the option get no `admin` block at all, so existing callers are unaffected.

### Changed

- **Stack upgrade to Next 16.3 + React 19.2 + Payload 3.88 + next-intl 4.14 + TypeScript 7.**
  Runtime deps bumped in `dependencies` and `peerDependencies` of every package; dev deps
  (including `typescript` → `^7.0.2`, `vitest` → `4.0.18`) bumped in the lib and each plugin.
  `bun.lock` regenerated from scratch.
- **`createWWWCollectionGlobal` no longer installs revalidation hooks.** The
  `afterChange` / `afterDelete` block is gone — hosts install their own revalidation plugin
  (`@pro-laico/payload-revalidate` or equivalent) and wire its tag invalidation through the
  pro-laico finders the lib's query layer now calls. `populatePublishedAt` remains wired as
  a `beforeChange` and is still exported from the lib.
- **`<Activity>` wraps rendered header / footer in `createRootLayoutExports`.** Instant
  navigations can now defer the off-screen activity until the user scrolls to it. Default
  `mode="visible"`.

### Removed

- **`safeCacheTag`** and the in-tree tag vocabulary (`createCollectionCacheKey`,
  `createAliasCacheKey`, `createListCacheKey`, `createJoinCacheKey`, `createGlobalCacheKey`,
  `createAllCacheKey`, `createDraftCacheKey`, `prefixedTag`). Hand-spelled tags no longer
  match anything — the lib now uses the tags `@pro-laico/payload-revalidate` already emits
  via `findDoc` / `findGlobal`.
- **`@justanarthur/payload-www/cache-keys` subpath export** (and the underlying
  `cacheKeys.ts`) — gone, since there is no in-tree vocabulary to export.
- **`defaultPluginsConfigs.revalidate` passthrough slot** on `WWWInputConfig` — the in-lib
  revalidation composer no longer exists, so the slot has nothing to wrap.
- **`cacheLife('weeks')` profile** — every cached getter now uses the built-in
  `cacheLife('weeks')`. No custom `cacheLife` config entry needed.

### Required

- **`cacheComponents: true` in `next.config.ts`** is now required. The `'use cache'` scopes
  in the query layer depend on Next 16's cacheComponents pipeline. Already on in the demo's
  `next.config.ts`; new hosts must add it.

### Fixed

- **`generateMetadata` short-circuits on a locale `routing` does not serve.** Any
  `/[locale]/...` segment — including bot-probed junk — ran a full document fetch and then
  emitted alternates for a locale the site has no routes for. Unknown locales now return
  empty metadata before the fetch.

## [1.4.2] - 2026-09-12

### Fixed

- **`buildAlternates` can no longer emit `undefined` inside a URL.** The canonical is
  computed independently of the alternates map, and `x-default` is only set when the default
  locale survives.

## [1.4.1] - 2026-09-12

### Fixed

- **Nested slugs are now split when building URLs.** `buildLocalizedPath` emitted the stored
  slug verbatim, so a page saved as `products_online-reservations` declared
  `https://site/products_online-reservations` as its canonical, sitemap `<loc>` and hreflang
  target while the route actually served `/products/online-reservations`. Both forms resolve,
  so this published a canonical that nothing on the site links to. The new `slugToPath`
  helper (exported from `render/metadata/slug`) applies the `_` → `/` nesting divider that
  `slugField` already documents.

- **Untranslated locales no longer claim the collection listing as their alternate.** When a
  doc had no slug in a locale the blank fell through the path template and produced the
  listing URL — every untranslated post advertised `hreflang="cs" → /cs/posts`, so hundreds
  of documents pointed at the same page and the hreflang cluster was discarded.
  `buildLocalizedPaths` now omits those locales. A blank slug is still honoured when the
  default locale is also blank, which is how the home page is addressed.

## [1.4.0] - 2026-09-11

### Added

- **`mcpPlugin` re-enabled in the default plugin set.** Reverses the 1.0.0 "Removed" entry —
  the official `@payloadcms/plugin-mcp` is now wired into the composer by default, with
  `find`, `create`, `update`, `delete` enabled for every collection and `find`, `update` for
  every global. Hosts tune via `defaultPluginsConfigs.mcp` on `WWWInputConfig`.

- **New public subpath `@justanarthur/payload-www/mcp`** re-exports `mcpPlugin` and
  `MCPPluginConfig` from `@payloadcms/plugin-mcp` for hosts that want to register the plugin
  manually (e.g. when not going through `createWWWConfig`).

- **`generateMeta` emits a title again when there is no meta and no fallback.** `45e4ae6`
  swapped the final `'Not found'` candidate for `fallback.name`, which left not-found and
  error pages with `{ title: undefined }`. Both candidates are now present, and `name` is
  part of the `fallback` type instead of a bracket-access escape hatch.

### Security

- With MCP enabled by default, every collection and global is mutable through `/api/mcp`
  (Streamable HTTP + SSE). Hosts that need a tighter surface should either pass
  `defaultPluginsConfigs: { mcp: (d) => ({ ...d, disabled: true }) }` to disable it outright,
  or override `collections` / `globals` per-entity to drop the write ops. Authentication is
  still required for all MCP access — the plugin does not bypass `req.user` checks.

## [1.0.0] - 2026-07-07

First stable release. The composer / collections / globals / page-renderers / sitemap surface is
locked; future changes follow semver.

### Breaking changes

- **`createWWWConfig()` takes no arguments.** Locales come from your Payload `localization` config;
  blocks / collections / globals / plugins are passed through the `WWWInputConfig` arg of
  `withWWWConfig(...)`. The previous `createWWWConfig({ locales, blocks, routing, ... })` signature
  was removed.
- **`defaultPluginsConfigs` replaces `defaultPlugins` callback.** Tune the lib's default plugin set
  via `defaultPluginsConfigs: { seo, imageHash, translator, mcp }` on `WWWInputConfig` — each
  entry is either a `(defaults) => override` or a replacement value. The old
  `defaultPlugins: (defaults) => defaults.filter(...)` callback is gone.
- **Pages / Posts `slug` is localized by default.** The slug field is `localized: true` (one slug
  per locale — `/about` in `en`, `/o-nas` in `sk`), stored in the collection's `_locales` table.
  Hosts on a single shared slug must pass `slugField({ localized: false })` (or override the field)
  and migrate the `slug` column into `<collection>_locales`.
- **`slugField()` is exported from `/fields` only** — the previous `/core-fields` subpath is gone.
- **Revalidation: only `createRevalidateCollectionGlobalHook()` ships.** It fires
  `revalidateTag('<slug><slug>_<locale>', 'max')` (collections) or
  `revalidateTag('<globalSlug>_<locale>', 'max')` (globals). There is no per-locale `revalidatePath`
  fan-out, no `createRevalidateCollectionHook({...})` factory, no `createRevalidatePageHooks()`,
  no `createRevalidateGlobalHook()` — hosts that need URL fan-out wire their own hook on top of
  this one.
- **Sitemap: only `createSitemapFromCollections` ships.** It is called from
  `app/(frontend)/sitemap.ts` and returns a `MetadataRoute.Sitemap` producer. The previous
  `createSitemapFile` / `createSitemapHandler` names are gone — do not import them.
- **Removed `static-pages` system pages from the default composer output.** Hosts that need 404 /
  500 pages build their own collection via `createWWWCollectionGlobal({...}, { slug:
  'static-pages', renderPath: '...', isDraft: false })` and mount a normal
  `createCollectionPageExports` against it. There is no `createStaticPagesCollection` /
  `createStaticPageExports` helper.

### Added

- **`RootJsonLd` component** auto-injected into the root layout by `createRootLayoutExports` when
  you pass `getServerSideURL`. Renders the SEO plugin's site-wide `Organization` / `WebSite` /
  `Product` JSON-LD as the first child of `<html>` so it ships in the initial HTML for crawlers.
- **`createRootLayoutExports` factory** (from `/render-pages`) wires the `[locale]/layout.tsx`
  route: locale validation, `setRequestLocale`, header + footer render, `NextIntlClientProvider`,
  optional `<RootJsonLd>`. Deps accept `getServerSideURL`, `providers`, and `htmlAttrs`.
- **`createCollectionPageExports({ slugShape })`** — `'single'` (default) for `[slug]` (Posts,
  static-pages) and `'catch-all'` for `[[...slug]]` (Pages). Drives `generateStaticParams` and
  slug segmentation.
- **`createWWWCollectionGlobal(fields, { slug, renderPath, isGlobalConfig?, isDraft? })`** —
  generic factory used internally for Pages / Posts / static-pages. Hosts can use it directly for
  custom collections. Sets access (`anyone` for system pages, `authenticatedOrPublished` for
  drafts), wires the revalidation hook and `populatePublishedAt` `beforeChange`.
- **Nav-link extension hook:** `link({ extraFields })` lets hosts append fields (e.g. `description`
  or a `navHover` mega-menu group) to the link group. `createHeaderGlobal` /
  `createFooterGlobal` expose `navColumnLinkFields` / `navItemLinkFields` to thread these into the
  `navColumn` / `navItem` blocks without redefining the whole nav.
- **Open Graph image attributes** are wired through the SEO plugin's `next-metadata` subpath and
  read by `generateMeta` for every page.
- **`createPostsCollection` ships an `afterChange` / `afterDelete` revalidation hook** (it didn't
  before — saves and deletes used to leave cached pages and the sitemap stale).

### Fixed

- Block render components declared via `custom.path` are now auto-registered in the admin importMap.
  The composer used to read `admin.custom.path` for blocks — inconsistent with collections / globals
  (which use `custom.path`) — so blocks with a top-level `custom.path` were silently skipped and
  didn't render. Now reads `custom.path` with `admin.custom.path` as a fallback.
- `queryAllLocaleSlugs` now re-reads the doc with `locale: 'all'` so a localized slug field
  resolves to its real per-locale map. Previously it queried a single locale (which returns a
  plain string), so every hreflang alternate reused the current locale's slug.
- `createRevalidateCollectionGlobalHook` swallows the `static generation store missing` error so
  it doesn't crash the seed-script path that runs outside Next.js.
- `createWWWCollectionGlobal` now grants `anyone` read access when `isDraft: false` — system
  pages like 404 / 500 need to be publicly fetchable even before they're "published".
- Slug-rename revalidation now fans out across every declared locale (not just the request locale).

### Changed

- `globals` / `collections` rename: the package now consistently uses **collections** as the
  umbrella term (collections + globals are both "config entities"). `createGlobalConfig` was
  folded into `createWWWCollectionGlobal({ isGlobalConfig: true, ... })`.
- Site-wide JSON-LD utilities were unified under `buildRootJsonLd` (Organization + WebSite +
  Product combined). Per-piece builders (`buildOrganizationLd`, `buildWebSiteLd`,
  `buildProductLd`) are still exported from `/metadata` for hosts that want them individually.
- SEO plugin's `meta` field now includes `keywords` and the localized field support added by the
  SEO plugin's own 1.3.x line (see `@justanarthur/payload-plugin-seo` README for options).
- Build script now sets `NODE_ENV=production` before invoking `bunup`, fixing the silent
  `jsxDEV` runtime crash on Next.js production builds.

### Removed

- **`mcpPlugin` is no longer wired into the default plugin set.** Hosts that want it should
  register it themselves via `plugins: (defaults) => [...defaults, mcpPlugin({...})]`. The
  composer previously injected MCP for every collection and global by default; the default-on
  behaviour caused excessive admin-tool surface and has been disabled until the MCP integration
  settles.