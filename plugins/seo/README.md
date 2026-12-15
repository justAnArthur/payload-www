# @justanarthur/payload-plugin-seo

SEO plugin for Payload CMS — adds a `meta` group field (title, description,
keywords, image, Open Graph, Twitter Card, robots, noindex) and a `/plugin-seo/generate`
HTTP endpoint for AI-assisted meta generation.

## Install

```bash
pnpm add @justanarthur/payload-plugin-seo
```

## Quick start

```ts
// payload.config.ts
import { seoPlugin } from '@justanarthur/payload-plugin-seo'

export default buildConfig({
  plugins: [
    seoPlugin({
      collections: ['pages', 'posts'],
      uploadsCollection: 'media',
      generateSEO: async ({ doc }) => {
        // call your LLM of choice; return any subset of the SEOMeta shape
        return { title: doc.title, description: doc.excerpt }
      }
    })
  ]
})
```

The plugin adds a `meta` group field to every collection in `collections`.
Editors can click **Generate** in the meta panel to invoke `generateSEO` (or
the OpenAI fallback if an OpenAI key is set).

### OpenAI key

The plugin takes the key from `openaiApiKey`, or reads `OPENAI_API_KEY` when the option is left
out. An unset or blank (empty or whitespace-only) `OPENAI_API_KEY` keeps AI generation off.
A blank `openaiApiKey` passed in options throws when the config is built: leave the option out
instead of forwarding an environment variable that may be empty.

Pass `openaiApiKey: false` to switch the model off whatever the environment holds, e.g. when
`OPENAI_API_KEY` is set for another plugin. `generateSEO` and the heuristic pass still run.

### Who can generate

`POST /api/plugin-seo/generate` answers only users who can open the admin panel (Payload's
`canAccessAdmin`). Anyone else gets a 401, and neither `generateSEO` nor OpenAI is called.

## Auto-generate meta on save

Set `autoGenerate` on the plugin to fill empty meta fields automatically —
no editor click required.

```ts
seoPlugin({
  collections: ['pages'],
  autoGenerate: {
    mode: 'onCreateOrUpdate',           // fires on every save
    onlyFillEmpty: true,                // never overwrite editor-set values
    deriveFrom: 'allScalars'            // heuristic: read every scalar field
  }
})
```

### `mode`

| Value | Behavior |
|---|---|
| `'onCreateOrUpdate'` (default) | Hook fires on every save — create and update. Editor-set meta is preserved because `onlyFillEmpty: true` is the default. |
| `'onCreate'` | Only the first save of a new doc. Subsequent saves never auto-fill. |
| `'onUpdate'` | Only subsequent saves (not the first). Useful for refreshing meta when source content changes. |
| `'off'` | Hook installed but does nothing. Same as omitting the option. |

### `deriveFrom`

Two shapes:

```ts
// (default) — heuristic: extract every scalar from the doc, apply name-based
// mapping rules. Field named `title` → meta.title, `description`/`excerpt`/
// `summary` → meta.description, image-like relation → meta.image, etc.
deriveFrom: 'allScalars'

// Explicit per-slot source field map. Read `data[sourceField]` verbatim
// and copy to the named meta slot. Useful when the collection has many
// text fields and the heuristic would pick wrong.
deriveFrom: {
  title: 'pageTitle',
  description: 'summary',
  image: 'heroImage',
  keywords: 'tags'
}
```

### `onlyFillEmpty`

Default `true`. Only meta fields that are currently empty get filled — the
editor's existing values are preserved across saves. Set to `false` to
overwrite editor-set meta on every save (rarely what you want).

### `timeoutMs`

Default `8000`. Hard cap on the LLM generator pass when `generateSEO` or
`openaiApiKey` is set. On timeout, the heuristic result is kept and the
save proceeds.

### What gets filled automatically

In `'allScalars'` mode the heuristic maps:

- `meta.title` ← a field named `title` (or first non-empty text field)
- `meta.description` ← a field named `description` / `excerpt` / `summary`
  (or first 155 chars of any `richText` body, or first 155 chars of any
  text scalar)
- `meta.image` ← an `upload` / `relationship` field whose name contains
  `image` / `cover` / `hero` (or the first image-like relation in the doc)
- `meta.keywords` ← a field named `keywords`, or top 8 unique tokens from
  the union of all text in the doc (stopword-filtered)

After the heuristic pass, `meta.title` is mirrored to `ogTitle` and
`twitterTitle`, `meta.description` to `ogDescription` and
`twitterDescription`, `meta.image` to `ogImage` and `twitterImage` — but
only into empty secondary slots.

The pass then calls `generateSEO` / OpenAI (if configured) to fill any
remaining empty slots. Generator failures or timeouts never block the save.

## Options reference

| Option | Type | Default | Notes |
|---|---|---|---|
| `collections` | `CollectionSlug[]` | — | Collections to add the `meta` group to. |
| `globals` | `GlobalSlug[]` | — | Globals to add the `meta` group to. |
| `fields` | `(args) => Field[]` | — | Override the default `meta` field. |
| `generateSEO` | `GenerateSEO` | — | User-supplied generation function. |
| `openaiApiKey` | `string \| false` | `OPENAI_API_KEY` | OpenAI key for the built-in fallback. `false` switches it off; blank throws; see [OpenAI key](#openai-key). |
| `tabbedUI` | `boolean` | `false` | Group fields into Content / SEO tabs. |
| `uploadsCollection` | `CollectionSlug` | — | Slug for image-relation fields. |
| `interfaceName` | `string` | — | TS interface name for the `meta` group. |
| `autoGenerate` | `AutoGenerateConfig \| false` | `undefined` | Auto-fill empty meta on save. See above. |

## Behaviour notes

- The auto-generate hook runs after the collection's or global's own `beforeChange` hooks, so it
  derives the meta from the data they leave.
- The plugin only writes into **empty** secondary slots (`ogTitle`, `twitterTitle`, etc.) — your
  editor-set values are never overwritten.
- The built-in OpenAI fallback (when only `openaiApiKey` is set) uses `gpt-4o-mini` and runs on every
  save where the heuristic pass leaves a slot empty.
- Generator failures / timeouts never block the save — the heuristic result stands and the doc
  publishes normally.
- `tabbedUI` is purely cosmetic; it splits the editor screen into Content / SEO tabs without
  touching the stored shape.

## Subpath imports

Advanced — for hosts that want individual pieces without the plugin runtime:

| Subpath | What's there |
|---|---|
| `@justanarthur/payload-plugin-seo` (root) | `seoPlugin` |
| `@justanarthur/payload-plugin-seo/types` | shared TS types (`SEOPluginConfig`, `SEOMeta`, etc.) |
| `@justanarthur/payload-plugin-seo/fields` | `metaField` factory, used when you want the field without registering the plugin |
| `@justanarthur/payload-plugin-seo/fields-components` | the client-side admin UI components |
| `@justanarthur/payload-plugin-seo/globals` | `createMetadataGlobal` (the SEO `metadata` global the lib's `createWWWConfig` registers), `createLlmsGlobal` (opt-in editorial settings for `/llms.txt`, see below) |
| `@justanarthur/payload-plugin-seo/site-defaults` | `createSiteDefaults` — read the SEO global for the current request |
| `@justanarthur/payload-plugin-seo/next-metadata` | `generateMeta` (used by `@justanarthur/payload-www/render-pages`) |
| `@justanarthur/payload-plugin-seo/root-jsonld` | `Organization` / `WebSite` JSON-LD helpers |
| `@justanarthur/payload-plugin-seo/opengraph-image` | `generateOpenGraphImage` (Next.js `ImageResponse` helper) |
| `@justanarthur/payload-plugin-seo/client` | client-side bits (already lazy-loaded by `@justanarthur/payload-www`) |

## llms.txt settings global

`createLlmsGlobal(options?)` adds an `llms` global that editors use to tune the `/llms.txt` and
`/llms-full.txt` routes built by `@justanarthur/payload-www/sitemap`'s
`createLlmsTxtFromCollections` / `createLlmsFullTxtFromCollections`. It is opt-in: nothing
registers it, so hosts that don't add it see no schema change. Adding it is a schema change —
generate and run a migration.

```ts
import { createLlmsGlobal } from '@justanarthur/payload-plugin-seo/globals'

globals: (defaults) => [...defaults, createLlmsGlobal({ collections: ['pages', 'posts'] })]
```

| field | effect |
|---|---|
| `siteName`, `summary`, `details` (localized) | the `# heading`, the `> summary` line and the markdown under it |
| `showLocales` | print the served locales under the summary |
| `collections[]` (`collection`, `title`, `exclude`) | rename or hide one collection's section |
| `pathSections[]` (`path`, `title`) | sections by URL path, listed first; replaces the code list when set |
| `exclude[]` | pages to leave out, by id, slug, path or URL |
| `extra` (localized) | markdown appended at the end |

Every field is optional; an empty field falls back to the options the route was created with.
By default only users of the admin collection (`config.admin.user`) can read or update it; pass
`access` to change that. The routes read it through the local API, which skips access.
`options.collections` turns the per-section collection field into a select; `slug` and
`interfaceName` (default `LlmsSettings`) rename it.

## Licence

MIT
