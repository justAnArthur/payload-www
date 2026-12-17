# @justanarthur/payload-plugin-translator

[Payload CMS](https://payloadcms.com) plugin that keeps localized docs in sync. On every save of a
listed collection or global, it schedules background jobs that translate each field from the source
locale into every other declared locale, using a configurable resolver (Google Translate, OpenAI,
LibreTranslate, or your own).

Editor UX: the publish and save buttons in the affected collections/globals are swapped for a
custom variant that surfaces the job status. Locales without translations stay empty until the job
finishes — the plugin never blocks the editor's save.

## Install

```bash
pnpm add @justanarthur/payload-plugin-translator
```

Requires `payload@^3.85.0` and `react@^19`. The plugin reads your `config.localization.locales` —
it short-circuits (returns the config unchanged) when there's only one locale or no localization.
If you set Payload's `config.localization.filterAvailableLocales`, the plugin follows it: the review
view, its bulk action and auto-translate on publish only use the locales it returns for the request.
With no locale left besides the default one, the admin nav has no **Translations** link.

## Quick start

```ts
// payload.config.ts
import { buildConfig } from 'payload'
import { translator, openAIResolver } from '@justanarthur/payload-plugin-translator'

export default buildConfig({
  plugins: [
    translator({
      collections: ['pages', 'posts'],
      globals: ['header', 'footer'],
      resolvers: process.env.OPENAI_API_KEY?.trim()
        ? [openAIResolver({ apiKey: process.env.OPENAI_API_KEY })]
        : []
    })
  ]
})
```

`openAIResolver` and `googleResolver` throw when the config is built if `apiKey` is blank or
missing, so add them only when you have a key. With no resolver configured, a translation run
(the translate job, the review view's translate and bulk actions) fails with an error saying
`translator({ resolvers })` is empty; publishing still works, and auto-translate logs the same
message and skips.

That's the whole integration. The first save of a Page doc schedules one translate job per non-source
locale; the job runs against your resolver and writes each translated field back into the
collection's `_locales` row.

## Built-in resolvers

| Resolver           | Import                                          | Env / config                    | Notes                                                            |
|--------------------|-------------------------------------------------|---------------------------------|------------------------------------------------------------------|
| `googleResolver`   | `@justanarthur/payload-plugin-translator/resolvers/google` | `apiKey` (Google Cloud Translation API) | Cheap, good for bulk text. Locale codes are remapped where useful (e.g. `ua` → `uk`). |
| `openAIResolver`   | `@justanarthur/payload-plugin-translator/resolvers/openAI` | `apiKey`, optional `model`/`baseUrl`/`prompt`/`chunkLength` | Best fidelity. Default model `gpt-4o-mini`. gpt-5.x uses `max_completion_tokens` + `reasoning_effort: 'low'` automatically. Slugs get a transliteration rule baked into the prompt. |
| `libreResolver`    | `@justanarthur/payload-plugin-translator/resolvers/libreTranslate` | `apiKey`, optional `url`/`chunkLength` | Self-host friendly. Same locale remap as Google.               |
| `copyResolver`     | `@justanarthur/payload-plugin-translator/resolvers/copy`     | none                            | Returns the source text verbatim. Useful as a fallback or for testing. |

You can supply multiple resolvers — they run in the order declared, and the first one to return
`success: true` wins for the chunk.

## Writing your own resolver

```ts
import type { TranslateResolver } from '@justanarthur/payload-plugin-translator/resolvers/types'

export const myResolver: TranslateResolver = {
  key: 'my-translator',
  resolve: async ({ localeFrom, localeTo, texts, req }) => {
    // call your translator of choice
    return { success: true, translatedTexts: ['...'] }
  }
}
```

`texts` is the flat string array extracted from the doc; you return the same-length array in
`translatedTexts`. Returning `{ success: false }` makes the job retry that locale.

## Options reference

| Option        | Type                  | Required | Notes                                                                  |
|---------------|-----------------------|----------|------------------------------------------------------------------------|
| `collections` | `CollectionSlug[]`    | yes      | Collections to auto-translate.                                         |
| `globals`     | `GlobalSlug[]`        | yes      | Globals to auto-translate.                                             |
| `resolvers`   | `TranslateResolver[]` | yes      | Tried in order; first to succeed wins per chunk.                       |
| `autoTranslate` | `boolean`           | no       | Default `true`. Only controls the afterChange hook that translates a document when it is published in the default locale. Set `false` to stop translating on publish; the translate jobs stay registered while `review` is on, so bulk translation from the review view still works. |
| `autoTranslateMode` | `'missing' \| 'untranslated' \| 'all'` | no | Default `'missing'`: a publish in the default locale fills empty fields in other locales and never changes a value the target already has, slugs included. `'untranslated'` also replaces text that still holds the source copy. `'all'` re-translates all text. See [What each mode changes](#what-each-mode-changes). |
| `languageDetection` | `boolean`       | no       | Default `true`. The review view flags translated fields written in another locale's language, and `untranslated` mode re-translates them. |
| `staleJobMinutes` | `number`          | no       | Default `15`. A translate job still marked running with no progress for this many minutes counts as dead (e.g. killed by a function timeout) and is cancelled, so its locales can be queued again. A running task refreshes its job a few times per this period. See [Stuck jobs](#stuck-jobs). |
| `slugNamespaces` | `CollectionSlug[][]` | no     | Groups of collections that share one URL namespace, e.g. `[['pages', 'posts']]` when both live at `/<slug>`. A translated slug is checked for a clash against every collection in its group. Default: each collection is checked only against itself. Startup fails if a group names a missing collection, a collection without a top-level `slug` field, or a collection twice. |
| `review`      | `boolean`             | no       | Default `true`. Adds the `/admin/translations` review view, its endpoints and the hidden `translation-status` collection (needs a migration on postgres). Also registers the translate jobs, see [Running the translate jobs](#running-the-translate-jobs). |
| `disabled`    | `boolean`             | no       | Skip the plugin entirely (no overrides, no jobs). Useful in tests.    |
| `_options.additionalTraverseRichText` | function | no | Hook to extend rich-text traversal — see below.             |

### Rich-text traversal hook

The plugin walks Lexical richText fields itself, but custom Lexical nodes (e.g. blocks the host
defines for landing pages) won't be visited. `_options.additionalTraverseRichText` lets you register
a custom walker:

```ts
translator({
  // ...
  _options: {
    additionalTraverseRichText: ({ root, onText }) => {
      // call onText(siblingData, attribute?) for every leaf string you find
      // siblingData mutates the doc tree in-place
    }
  }
})
```

The hook receives `onText` which mutates the data tree, plus the current node as `siblingData`.
It is called for every node without a `text` property, including `block` and `inlineBlock` nodes.

## What each mode changes

"The target has a value" means the database stores one for that locale. Payload's afterRead fills
a field's `defaultValue` into a locale that was never saved; the translator reads the stored
document (`payload.db`) instead, so such a locale gets the source's values. Once a locale was
saved, by an editor or a translation, Payload stores its defaults too, and they are its own.
The stored document only decides whether a value is there: what the review view shows, and what a
job works on, is still what afterRead returns, so a field hidden by read access, `hidden` or a hook
is neither shown nor written.

| | `missing` (default) | `untranslated` | `all` |
|---|---|---|---|
| Empty text, rich text, json string | translated | translated | translated |
| Text the target already has | kept | replaced if it is still the source copy or in another locale's language | re-translated |
| Rich text the target has, including one holding only images or blocks | kept | as text | as text |
| Slug the target already has (`''` included) | kept | kept | kept |
| Localized select, checkbox, radio, number, date, code, email, point, upload, relationship, URL/email/number-only text, and rich text with no text to translate | copied from the source only when the target has none | same | same |
| JSON keys and non-text JSON values only the target has | kept | kept | kept |
| Field marked `custom: { translator: { skip: true } }` | never translated or copied, see [Keeping a field out of translation](#keeping-a-field-out-of-translation) | same | same |
| Localized array or blocks field, target has no rows | built from the source and translated | same | same |
| Localized array or blocks field, target rows line up with the source (same count and, for blocks, the same block type at each index) | **left alone**, empty fields in the rows included | their fields follow the rules above: empty ones are filled | same |
| Localized array or blocks field, target rows don't line up | **left alone**, and not counted in the review view | same | same |

A non-localized value is shared by every locale, so it is never in question.

Target rows of a localized array or blocks field have their own ids and no link to their source
row, so the translator can't tell a row the target locale added on purpose (an extra nav link,
legal link or office) from an out-of-date one. That is why no mode adds, drops or reorders rows
the target locale already has: when the source gains a row, add its translation in that locale
yourself, or empty the field in that locale and translate it again.

So a locale that has rows of its own (a page laid out differently per locale, its own menu) is
never changed by a publish: `missing`, what auto-translate runs, fills a localized array or blocks
field only when the target locale has no rows in it, and then copies and translates every source
row. A field left empty in a row the target has can be the locale's choice, or belong to a different
row that only sits at the same index, so `missing` doesn't fill it. To fill such fields (a field
added to a block later), run `untranslated`.

Rows that line up are matched by position: `untranslated` fills an empty field of whichever target
row sits at that index and replaces text still holding the source copy; `all` also re-translates
the rest of its text.

The editor's translate dialog works on the form, not the stored document, and saves nothing: its
*only empty fields* button fills every empty field, including those in rows the locale already has
that line up with the source, and keeps every value already set. The editor sees the result before
saving. Its other button re-translates everything, like `all`.

The review view counts as missing exactly the fields an `untranslated` job (what the bulk fix runs)
would fill, so a bulk action never re-queues a document no job can change.

## Keeping a field out of translation

Some localized fields hold a value that belongs to one locale's site rather than copy: a GA4
measurement ID, a contact email or phone, a URL, map coordinates, an external ID. Copying the
source's value into other locales would be wrong (every domain would report to the source's GA4
property), so mark such a field on its config:

```ts
{
  name: 'ga4MeasurementId',
  type: 'text',
  localized: true,
  custom: { translator: { skip: true } }
}
```

A skipped field is left out of everything the translator does, in every mode and from every entry
point (auto-translate on publish, the bulk actions, the editor's translate dialog):

- its value is never translated, and never copied from the source, not even into an empty target;
- the value a locale already has is kept, and an empty one stays empty;
- the review view doesn't list it, so an empty target doesn't count as missing or lower the
  coverage, and changing it in the source doesn't mark the document as changed.

It works on any field type and on a tab. On a group, array, blocks, row, collapsible or tab it
covers every field inside. Where the translator copies rows from the source (a locale with no rows
of a localized array or blocks field yet, or a shared, non-localized array), the copies leave out
the skipped values that belong to one locale. Values in a shared array row are every locale's, so
they stay.

In a block or inline block inside lexical rich text, a skipped field of the block is honoured too:
its text is never queued, even when an `additionalTraverseRichText` hook asks for it, and after a
re-translation the block keeps the target's own value (matched by block id), or none. The hook
receives the block's field config as `fields`.

**A skipped field that is `required` must be filled in by hand in every locale.** When a locale has
no value for it, nothing fills it in, so that locale's translation save fails validation and is
reported as invalid data (see [Per-locale failures](#how-it-works-under-the-hood)). That covers a
top-level field, a field in rows built for a new locale, and a required custom URL of a
`link({ skipUrlTranslation: true })`. The other locales are still saved. Fill the value in for
that locale, then translate it again.

`custom: { translatorSkip: true }`, an older undocumented spelling, still works.

## How it works under the hood

- On plugin init: swaps the Publish/Save buttons per collection/global and adds an admin-only
  endpoint at `/api/translator/translate`. When `autoTranslate` or `review` is on it also registers
  the `translateEntityToLocale` **task** and the `translateEntityToLocales` **workflow**, and keeps
  finished jobs (`deleteJobOnComplete: false`) so the review view can show them.
- On `afterChange` (when `autoTranslate: true`): the plugin enqueues one workflow run per document
  covering every non-source locale. The workflow runs one task per locale, one after another; each
  extracts translatable fields, asks the resolver, and writes the result back into that locale.
- **Per-locale failures.** A locale that fails doesn't stop the ones after it. A transient error
  (resolver or database) fails that locale's task and Payload retries it; finished locales are not
  run again. A deterministic failure is not retried: the locale is not saved, the reason is stored
  on its `translation-status` row and shown in the review view, and the job fails once listing
  every locale's reason. The deterministic failures are:
  - **Slug clash**: the translated slug already belongs to another document in that locale (e.g.
    SK `kontakt` → CS `kontakt` when a CS-only page has it), in the same collection or, with
    `slugNamespaces`, in any collection of its group. Nothing is written for that locale, so
    the document keeps no slug and no URL there, and the other document is untouched. Fix it by
    giving the document a different slug in that locale, or by unpublishing the other page, then run
    *Translate untranslated fields* on the locale.
  - **Invalid data**: any other field validation error from the save.
- **The index page.** A source slug `''` (the index) becomes `''` in the target locale, so the
  index translates like any page; where the target locale already has its own index page, that is
  a slug clash. A target slug that is already set, including `''`, is never re-translated.
- The plugin de-duplicates via `AUTO_TRANSLATE_MARKER` — re-running it on an already-attached hook
  is a no-op, so it's safe to wrap multiple plugins around the same collection.

## Reviewing translations

With `review` on, **Translations** appears in the admin nav (`/admin/translations`):

- **Overview**: one row per document (paged, newest first) or global, one column per target locale.
  Each cell shows the share of translatable fields that have a translation. `404` means the locale
  has no slug, `!` means the last job could not save that locale (hover for the reason, e.g.
  ``slug clash: `kontakt` already belongs to pages #28 in cs``), `↻` means the source changed since
  the last translation, `✓` means someone reviewed that locale against the current source.
- **Detail** (click a cell): every translatable field with the source and target text side by side,
  marked `missing`, `same as source` (likely never translated) or `placeholders differ`, plus why
  the last job could not save the locale, and the last auto-translate job and its error. Actions: *Translate missing fields*, *Re-translate all*,
  *Mark reviewed*.

- **Wrong language**: translated fields are checked with [eld](https://github.com/nitotm/efficient-language-detector-js)
  (small n-gram set, loaded lazily on the server, limited to the configured locales). A field is
  flagged, shown as `⚑` in the overview and `xx detected` in the detail, only when it has at least 40
  characters and 5 words after dropping emails, urls, numbers and slashed loanwords, is not a
  list of short lines, and the detected language leads the expected one by a margin (wider for close
  pairs such as cs/sk and es/pt, and for text under 80 characters). Flagged fields count against
  coverage, so bulk and per-document fixes re-translate them. The check can't run while
  drizzle-kit is loaded (`next dev` with push, `payload migrate:create`, migrations): drizzle-kit
  adds an enumerable `Array.prototype.random` that breaks eld, so the check fails with an error
  saying so. Set `languageDetection: false` there; tracked in
  [#47](https://github.com/justAnArthur/payload-www/issues/47).
- **Bulk fix**: *Translate untranslated* queues one translate workflow per incomplete document,
  for all locales or one, in `untranslated` mode (empty fields and fields still holding the source
  copy; existing translations and slugs stay). Locales a pending job already covers are skipped.
  The overview shows queued, running and failed jobs, and *Run a batch now* processes a few without
  waiting for the job runner. Works with `autoTranslate` on or off: `review` registers the jobs
  itself. Queued jobs only run when something runs them, see below.

The view only lists collections and globals the signed-in user can read, and the endpoints behind
the actions require a user.

## Running the translate jobs

The afterChange hook and the bulk action only **queue** jobs in the `payload-jobs` collection. The
plugin does not run them and does not set `jobs.autoRun`. A host needs one of:

- **A cron that calls the jobs endpoint**: `GET /api/payload-jobs/run?limit=50` on a schedule
  (e.g. a Vercel cron). Payload checks `jobs.access.run`, which by default allows only a signed-in
  user, so give the cron a secret and allow it there:

  ```ts
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) throw new Error('CRON_SECRET is not set')

  // in buildConfig
  jobs: {
    access: {
      run: ({ req }) => Boolean(req.user) || req.headers.get('authorization') === `Bearer ${cronSecret}`
    }
  }
  ```

- **`jobs.autoRun`** in the host's Payload config, on a long-running server (not serverless):
  `autoRun: [{ cron: '* * * * *', limit: 10, queue: 'default' }]`. The translate jobs use the
  `default` queue.

Without either, jobs stay queued until an editor clicks *Run a batch now* in the review view, which
runs three at a time in that request.

### Stuck jobs

A job whose run is killed before it finishes (a serverless function timeout, a crash, a deploy)
stays marked `processing` for good. Payload's runner only picks jobs that are not processing, and
Payload 3.x has no timeout for running jobs, so nothing would ever run or fail it, and the review
view would keep counting it as pending and never queue its locales again.

The translator cancels such jobs with Payload's own `payload.jobs.cancel`:

- **When**: a translate job counts as stuck when it is still processing and its row has not
  changed for `staleJobMinutes` (default 15). Payload writes the row when it picks the job up and
  after each locale, and while a locale is being translated the task refreshes `updatedAt` a few
  times per `staleJobMinutes`. A dead run stops refreshing it; a slow live one doesn't.
- **Where**: in Payload's `GET /api/payload-jobs/run` endpoint, before Payload runs the queue.
  Payload has no hook before jobs run, so the translator wraps that endpoint through
  `jobsCollectionOverrides`; it cancels only for a caller `jobs.access.run` allows (a host's own
  access function is asked once per request; Payload's handler reuses the answer). A host whose
  cron calls the endpoint (e.g. a Vercel cron) recovers with no one in the admin. If cancelling
  fails, the error is logged and Payload still runs the queue. Startup fails if a later
  `jobsCollectionOverrides` replaced the endpoint without the wrapper. It also runs
  before a bulk action and before *Run a batch now*. Loading the review view only reads.
- **Result**: the cancelled job shows as failed. Each locale it had not finished gets the failure
  `stopped: the job made no progress for over N minutes …` in the review view; locales it
  finished keep their result. The next bulk action or publish queues them again.

A host that runs jobs another way (`jobs.autoRun`, or its own `payload.jobs.run`) cancels first:

```ts
import { cancelStaleTranslateJobs } from '@justanarthur/payload-plugin-translator/jobs'

await cancelStaleTranslateJobs(req) // uses staleJobMinutes; or { olderThanMinutes: 20 }
await payload.jobs.run({ req, limit: 50 })
```

A translate job checks that it was not cancelled when it starts and again right before it writes
a locale, and stops if it was. So a job cancelled while it worked or waited in a batch (Payload
marks every job of a batch processing up front) never writes over the job that replaces it. What
remains:

- a cancel that lands between that check and the write; the write is a single update, so the
  window is milliseconds.
- a process that is alive but stalled (blocked, no heartbeat) for `staleJobMinutes` is cancelled
  and stops at its next check; the locale it was on is then translated by the replacement job.

The heartbeat beats every `staleJobMinutes / 4`, and at least once a minute. The default is fine on Vercel and on long-running servers.

### The jobs config the translator sets

When it registers the jobs, the translator also sets two `jobs` options and keeps the rest of the
host's `jobs` config:

- `deleteJobOnComplete: false`: finished jobs stay, so the review view can show each document's
  last translation run. A host that sets `deleteJobOnComplete: true` gets an error at startup
  instead of having it silently turned off.
- `jobsCollectionOverrides`: shows the **Payload Jobs** collection in the admin nav under
  **System** (Payload hides it by default), so editors can see queued and failed translations.
  A host's own `jobsCollectionOverrides` still runs, after this, and has the last word; return
  `admin: { ...defaultJobsCollection.admin, hidden: true }` from it to hide the collection again.

### Migration when turning on jobs

Registering a task or workflow makes Payload add the `payload-jobs` collection. On postgres and
sqlite that is new tables (`payload_jobs`, `payload_jobs_log`) and their enums, including the task
and workflow slugs; a host that already had other jobs gets new enum values instead. Run
`payload migrate:create` after upgrading if the host had no jobs before, or had jobs but not the
translate ones. MongoDB needs no migration.

### Migration for the unique translation status

`translation-status` has a unique index on (`entity`, `locale`) so two writers can't create the
same row twice. On postgres and sqlite run `payload migrate:create` and the migration after
upgrading. If the table already holds duplicate rows, the index can't be created: delete the
older duplicates first (keep the newest `updatedAt` per `entity` and `locale`). MongoDB builds the
index itself.

### Migration for the per-locale failure

The `translation-status` collection (added with `review`) has a `failure` field since the
per-locale failure fix. On postgres and sqlite that is a new `failure` column on
`translation_status`: run `payload migrate:create` and the migration after upgrading. A host
that also turns on the jobs with this upgrade covers both in one migration. MongoDB needs no
migration.

## Manual translation

Two escape hatches when you don't want the auto-hook:

```ts
// the operation (Payload `operation` you can call from custom endpoints)
import { translateOperation } from '@justanarthur/payload-plugin-translator'

// the job factories (advanced — you usually don't need these directly)
import { createTranslateTask, createTranslateWorkflow } from '@justanarthur/payload-plugin-translator/jobs'
```

For most hosts the auto-hook + resolver list is enough.

## Licence

MIT