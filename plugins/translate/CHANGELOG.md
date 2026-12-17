# Changelog

All notable changes to `@justanarthur/payload-plugin-translator` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The plugin follows Payload's `localization.filterAvailableLocales`. The review view, its bulk action
  and endpoints, and auto-translate on publish used to cover every configured locale; they now use
  only the locales the function returns for the request, as the admin's locale menu does. With none
  left besides the default one, the **Translations** nav link is hidden. The wrong-language and
  same-text checks still compare against every configured locale. A locale that becomes available later
  starts empty: run *Translate untranslated* for it. Without the function nothing changes, and a
  hook's own `targetLocales` option still wins.
- Field-level opt-out: `custom: { translator: { skip: true } }` on a field or tab keeps it out of
  translation in every mode and path (auto-translate, bulk, the editor dialog). Its value is never
  translated or copied from the source, rows built for a new locale leave it out, and the review
  view doesn't count it. Meant for per-locale identifiers such as a GA4 measurement ID, emails,
  phones, URLs and coordinates. Rows copied from the source leave out the skipped values that
  belong to one locale, and blocks inside lexical rich text honour it too. A required skipped
  field that a locale lacks makes that locale's save fail as invalid data. The older
  `custom: { translatorSkip: true }` (text fields only) still works and now covers every field type.
- `additionalTraverseRichText` receives the block's field config as `fields`.
- `slugNamespaces` option: groups of collections that share one URL namespace, e.g.
  `[['pages', 'posts']]` when both live at `/<slug>`. A translated slug is checked for a clash
  against every collection in its group, not only its own. The default keeps the current
  behaviour (each collection on its own). Startup fails if a group names a missing collection, one
  without a top-level `slug` field, or a collection twice.
- `staleJobMinutes` option and `cancelStaleTranslateJobs` (see Fixed).
- Slovak (`sk`) admin texts for every resolver button, modal and message, so a Slovak admin
  shows "Preložiť pomocou AI", "Preložiť všetko" and "Preložiť iba prázdne polia" instead of
  raw keys such as `plugin-translator:resolver_openai_buttonLabel`. A test fails if any
  language lacks a key that `en` has.

### Changed

- **Breaking:** `openAIResolver` and `googleResolver` throw when constructed with a blank,
  whitespace-only or missing `apiKey`. They used to accept it and fail only when a translation
  ran. Add the resolver only when you have a key, e.g. no
  `openAIResolver({ apiKey: process.env.OPENAI_API_KEY! })` with the variable possibly unset.
- With no resolver configured, every translation run fails with one message saying
  `translator({ resolvers })` is empty and that the OpenAI resolver needs a non-blank API key:
  the translate job, the translate operation (400 instead of
  "Resolver with the key … was not found"), the review view's translate action and its bulk
  queue (which used to queue jobs with no resolver). Auto-translate logs the same message and
  skips, as before.

- With the translate jobs registered (`review` or `autoTranslate` on), the host's own `jobs`
  options are no longer overwritten:
  - **Breaking:** `jobs.deleteJobOnComplete: true` in the host config throws at startup. The
    translator used to set it to `false` silently; the review view needs finished jobs.
  - A host's `jobs.jobsCollectionOverrides` now runs (after the translator's) instead of being
    dropped, and can hide the jobs collection again.
  - Hosts with `autoTranslate: false` and `review` on now see **Payload Jobs** under **System**
    in the admin nav, as hosts with `autoTranslate` on already did.
- The review view fails with an error naming the missing jobs when something removed the
  translate workflow or the `payload-jobs` collection from the config, instead of quietly
  showing no job progress. The detail view's last-job chip does the same, and a failed jobs
  query now surfaces as an error instead of showing no job; "no job yet" still shows nothing.

### Fixed

- A translation of a global saved every field the target locale lacked as the default locale's
  value when localization fallback is on: Payload's global update reads the stored global with
  fallback. The translator now writes collections and globals with `fallbackLocale: false`.
- **`missing` mode filled empty fields in rows a target locale already had.** A localized array or
  blocks field whose rows lined up with the source (same count and block types) had its empty
  fields filled on every publish, so a locale with a layout of its own (a page with its own blocks
  per locale, its own menu) got source text in fields it left empty on purpose, or in a different
  row that only sat at the same index. `missing` now leaves such a field alone entirely, as 5.0.1
  did: it copies and translates the source rows only into a target locale that has none.
  `untranslated` and `all` still fill empty fields in rows that line up; run `untranslated` for a
  field added to a block later.
  The editor's *only empty fields* button keeps filling them: it sends the new `fillOwnRows`
  option with `missing`, since the editor sees the result before saving. A publish never sets it.

- **`missing` mode (the default, and what every publish runs) overwrote existing translations.**
  Its contract is "fill only empty fields; never touch a value the target locale already has,
  slugs included", but several kinds of value were not covered by it:
  - Localized select, radio, checkbox, number, date, code, email, point, upload and relationship
    fields were always copied from the source locale, over whatever the target locale had set
    (a locale's own image, linked page, office or CTA style).
  - A localized array or blocks field whose target rows differed from the source (a different
    count, or a different block type at some index) was rebuilt in the source's shape, so rows only
    the target locale had were deleted: a locale's extra header nav or footer legal links, its own
    offices, and so on.
  - Rich text holding only images or blocks counted as empty, so it was replaced.

  What a target locale "has" is now read from the database as stored (`payload.db`, without
  afterRead). Payload's afterRead fills a field's `defaultValue` into a locale that was never
  saved, so a checkbox defaulting to `false` or a select defaulting to `'a'` used to look set and
  would never get the source's value. A locale that was saved, by an editor or by a translation,
  stores its values, defaults included: from then on they are its own. The stored value only
  decides set or unset; what is shown and written is still what afterRead returns, so a value
  hidden by read access, `hidden` or a hook never reaches the review view and is never written.

  The rules, in every mode:
  - A localized non-text value is copied from the source only when the target has none stored
    (`null`, missing, `''` or `[]`; a stored `false`, `0` or default is a value).
  - Rich text with any content, an image or a block included, is set. Rich text with no text to
    translate is copied like a non-text value: only into an empty target.
  - A localized array or blocks field the target has no rows in is built from the source and
    translated (rows built this way used to stay in the source language in `missing` and
    `untranslated` mode).
  - A localized array or blocks field the target has rows in is never rebuilt, and no mode adds,
    drops or reorders its rows: target rows carry no link to their source row, so a row the locale
    added on purpose can't be told from an out-of-date one. When the rows line up with the source
    (same count and, for blocks, the same block type at each index), their fields follow the mode
    like any other field: `missing` fills their empty fields, e.g. a field added to a block later.
    When they don't line up, the field is left alone, and the review view no longer counts its
    fields, since no job would change them: add new rows in that locale yourself.
  - In `all` mode, json keys only the target has, and urls, emails and number-only text the target
    already has, are kept instead of being reset to the source.

  The review view counts as missing exactly the fields a job would fill. **If you relied on a
  publish copying a changed image, relationship or select, or new rows, into other locales, set
  them in those locales yourself**; the README's "What each mode changes" lists every case.
- **A translate job killed mid-run blocked its locales for good.** A job whose function was killed
  (a serverless timeout, a crash, a deploy) stayed `processing: true`. Payload only runs jobs that
  are not processing, and has no timeout for running ones, while the review view counted it as
  pending, so bulk never queued that document and locale again. Now:
  - A translate job still processing with no progress for `staleJobMinutes` (new option, default
    15) is cancelled with Payload's `payload.jobs.cancel`. The locales it had not finished record
    why in the review view; the ones it finished keep their result.
  - This runs in Payload's own `GET /api/payload-jobs/run` endpoint, which the translator wraps,
    before Payload runs the queue: a host whose cron calls it recovers on its own. A failing
    cancel is logged and the queue still runs, a host's `jobs.access.run` is asked once per
    request, and startup fails if a later `jobsCollectionOverrides` removed the wrapper. It also runs
    before a bulk action and before *Run a batch now*, but no longer when the review view loads.
    Hosts that run jobs some other way (`jobs.autoRun`, their own `payload.jobs.run`) call the new
    `cancelStaleTranslateJobs(req)` from `@justanarthur/payload-plugin-translator/jobs` first.
  - A running task refreshes its job's `updatedAt` a few times per `staleJobMinutes`, so a slow but
    live job is not taken for a dead one.
  - A job checks that it was not cancelled when it starts and right before it writes a locale, so
    a job cancelled while it worked or waited in a batch never writes over its replacement.
  - What remains: a cancel landing in the moment between that check and the write; and a job whose
    process is alive but stalled (no heartbeat) for `staleJobMinutes` is cancelled, and stops at its
    next check.
- **Language detection failed with an opaque `TypeError: word.substring is not a function`
  whenever drizzle-kit was loaded** (`next dev` with push, `payload migrate:create`, migrations).
  drizzle-kit 0.31.7 adds an enumerable `Array.prototype.random`, and eld 2.1.0 walks arrays with
  `for…in`. The translator now checks for such properties before it calls eld and fails with an
  error naming them and what to do (`languageDetection: false` where drizzle-kit runs). It patches
  no global; the fix belongs in eld or drizzle-kit, tracked in
  [#47](https://github.com/justAnArthur/payload-www/issues/47). The package's own `test` script
  runs `bun test --isolate` for the same reason until then.
- **Concurrent writes could duplicate a translation status row.** Rows are now unique per entity
  and locale (a new unique index on `translation-status`), and a writer that loses the race
  updates the row the other created. **On postgres and sqlite run `payload migrate:create` and
  the migration**; if a host already has duplicate rows, delete the extra ones first or the index
  can't be created. MongoDB builds the index itself.

- **One locale failing no longer stops the others, and a slug clash is not retried.** A translate
  job covers several target locales, one after another. When one locale failed, the error ended
  the job, so the locales after it were never translated, and Payload retried the whole job
  three times before marking it failed. On a host with one domain per locale this happened on
  every publish: the SK page `kontakt` translated to CS `kontakt`, which a CS-only page already
  had, the unique slug index rejected it, and DE and EN were never tried.
  Now:
  - every locale runs even when an earlier one failed. A transient error (resolver down,
    database unreachable) still fails the task, and Payload retries it; the retry skips the
    locales that already finished. Payload's job log keeps only the first error, so every
    failing locale's error is also logged and stored on its translation status.
  - a translated slug that another document already holds in that locale is checked before
    the write, trashed documents included (they keep their slug). A slug the unique index
    rejects after that check (another save took it meanwhile) is a slug clash too.
    **That locale is not saved at all**: the document keeps no slug there and so
    no URL, and no existing translation or slug is touched. Saving the other fields without
    a slug is not possible as a publish (the slug is required) and as a draft would mark the
    whole document as changed, and the next publish in any locale would publish it.
  - a slug clash or a field validation error is deterministic, so it is not retried: the task
    completes with the failure as its output, and the job fails once with every locale's
    reason, e.g. ``cs: slug clash: `kontakt` already belongs to pages #28 in cs``.
  - the reason is stored per locale on the `translation-status` collection (new `failure`
    field). `/admin/translations` shows it as `!` in the overview cell and as a red
    *not saved* chip on the detail page, until a translation or review of that locale succeeds.
    The review view's per-document translate action reports it the same way instead of a
    generic validation error.
  **Migration:** every host with `review` on (the default) gets a new `failure` column on
  `translation_status`. On postgres and sqlite create and run a migration
  (`payload migrate:create`); when upgrading from 4.x, one migration covers this and the jobs
  tables below. MongoDB needs none.
- **The index page (empty slug) translates.** The source slug `''` addresses the index, but the
  traversal skipped empty values, so the target locale had no slug and the required slug failed
  validation (`The following field is invalid: Slug`) on every run. The target now gets `''`
  too, which is a slug clash when that locale already has its own index page. A stored `''` in
  the target is kept like any other existing slug, so a translation never moves a locale's index.

- **Bulk translation works with `autoTranslate: false`.** The translate task and workflow were
  registered only with `autoTranslate` on, so a host that turned off translate-on-publish got
  "Bulk translation needs autoTranslate enabled, which registers the translate jobs" from
  *Translate untranslated* in `/admin/translations`, and the view showed no job progress.
  The jobs are now registered whenever `review` or `autoTranslate` is on; `autoTranslate` only
  gates the afterChange hook. With `review: false` and `autoTranslate: false` nothing changes.
  **Migration:** a host with `autoTranslate: false` and `review` on (the default) now gets the
  `payload-jobs` collection. On postgres and sqlite create and run a migration
  (`payload migrate:create`) for the new `payload_jobs` and `payload_jobs_log` tables and their
  enums. MongoDB needs none. The jobs also need a runner (a cron on `/api/payload-jobs/run` or
  `jobs.autoRun`); see "Running the translate jobs" in the README.

- **The translate modal and its buttons are styled with no host setup.** Bun moved the CSS the
  client components import into `dist/client.css` and dropped the import from `dist/client.js`,
  so a host that didn't import `client.css` itself got a see-through modal laid over the page and
  the AI Translate button stacked above Publish. A post-build step now makes the client entry
  import its own `client.css`, as `@payloadcms/ui` does, and fails the build if extracted CSS has
  no entry to import it. The modal now matches Payload's confirmation modal (blurred backdrop,
  centred panel, a visible close icon) in the admin's theme tokens, light and dark. A host that
  already imports `@justanarthur/payload-plugin-translator/client.css` can drop the import;
  keeping it is harmless.

- **The translations detail view renders again** (regression in 3.4.0): the per-entity review
  loader stripped the field rows from every locale's result the way the overview does, so
  opening a locale cell crashed the admin with
  `Cannot read properties of undefined (reading 'filter')` — `review.fields` was undefined.
  Field rows now stay on the entity review; the overview strips them where it always did.

- **Short fields copied from another locale are now flagged and retranslated.** The statistical
  wrong-language check only fires on long prose (≥40 chars, ≥5 words), so the damage left by the
  old locale race — one locale's translation filed under another, concentrated in titles,
  headings and labels — was invisible: the translations view showed the locales as fully
  covered and "translate untranslated" had nothing to act on. The review and the untranslated
  retranslation now also treat a value that is byte-identical to the same field in another
  non-close-pair locale (and differs from the source) as wrong language. Values equal to the
  source are excluded, so brands, addresses and shared labels never trigger it.

- **The language detector's locale subset is now set per call.** eld keeps global state, and the
  first `loadWrongLanguageCheck` caller's locale list previously decided what every later caller
  in the process could detect.

- **Edits that only change non-translatable fields now propagate to every locale.**
  The traversal always copied localized relationships/selects (and row-count changes)
  from the source locale into the outgoing payload, but both persist paths skipped the
  write when the resolver had nothing to translate — so switching a nav link from a
  custom URL to an internal document reference in the default locale left every other
  locale holding its stale reference, exposed the moment the shared `type` field
  flipped. The traversal now counts value copies that changed the target
  (`syncedCount` on the result), and both the task and the endpoint persist whenever
  anything was translated *or* synced.

- **Translating a locale that is missing block rows no longer fails required-field
  validation on empty rich text.** Rebuilt localized block rows started as bare
  `id`/`blockType` skeletons, and fields the traversal skips — rich text with no
  translatable text, empty text/json — never made it into the outgoing payload, so a
  required `richText` field failed with
  `ValidationError: The following field is invalid: … RichText`. Rows are now seeded
  from a clone of their source row (existing target values still win), and a top-level
  empty rich text is carried over when the target locale has no value.

- **Concurrent translate jobs can no longer write one locale's translations into another
  locale's rows** (including the default locale). Payload's jobs runner hands every
  concurrently-running job the same `req` object (only `transactionID` is isolated), and each
  Local API call mutates `req.locale`/`req.fallbackLocale` on it. Because Payload re-reads
  `req.locale` lazily while merging incoming values into the per-locale rows, one job's read
  could decide the locale another job's update filed its translations under — observed as the
  English document ending up with Spanish titles and slugs after a bulk translation run.
  Every `findEntityWithConfig`/`updateEntity` call now isolates `locale` and `fallbackLocale`
  on its own req proxy (`isolateObjectProperty`), so concurrent workflows stop sharing that
  mutable state.
- The translate modal no longer renders its resolver buttons when the admin is editing the
  default locale, and `translateOperation` now refuses `locale === defaultLocale` with a 400.
  The default locale is the source every other locale is translated from; translating into
  it replaced the source of truth with machine back-translations.
