<a href="https://github.com/justAnArthur/payload-www"><img src=".github/banner.svg" alt="Payload CMS website toolkit: Collections, blocks, JSON-LD and Next.js page renderers from one config builder, plus plugins for SEO, translation and image hashes." width="100%"></a>

# payload-www

[![payload-www](https://img.shields.io/npm/v/@justanarthur/payload-www?label=payload-www)](https://www.npmjs.com/package/@justanarthur/payload-www) [![plugin-seo](https://img.shields.io/npm/v/@justanarthur/payload-plugin-seo?label=plugin-seo)](https://www.npmjs.com/package/@justanarthur/payload-plugin-seo) [![plugin-translator](https://img.shields.io/npm/v/@justanarthur/payload-plugin-translator?label=plugin-translator)](https://www.npmjs.com/package/@justanarthur/payload-plugin-translator) [![imagehash-plugin](https://img.shields.io/npm/v/@justanarthur/payload-imagehash-plugin?label=imagehash-plugin)](https://www.npmjs.com/package/@justanarthur/payload-imagehash-plugin) [![plugin-guide](https://img.shields.io/npm/v/@justanarthur/payload-plugin-guide?label=plugin-guide)](https://www.npmjs.com/package/@justanarthur/payload-plugin-guide)

A [Payload CMS](https://payloadcms.com) website toolkit — a reusable config builder and a set of
Payload plugins, developed together in a [Bun](https://bun.sh) workspace monorepo.

```bash
bun add @justanarthur/payload-www \
  @justanarthur/payload-plugin-seo @justanarthur/payload-plugin-translator @justanarthur/payload-imagehash-plugin
# the other peers (payload, next, next-intl, @pro-laico/*) are listed in packages/payload-www/package.json
```

## Structure

| package | path | README | description |
|---|---|---|---|
| `@justanarthur/payload-www` | `packages/payload-www` | [README](packages/payload-www/README.md) | Reusable Payload website template — config builder, collections, globals, blocks, fields, access, hooks, metadata (JSON-LD, hreflang), page renderers, and test helpers. |
| `@justanarthur/payload-plugin-guide` | `plugins/guide` | [README](plugins/guide/README.md) | Editor how-to page in the admin: shared Slovak/English chapters, a chapter generated from the config, and per-site chapters. Standalone: hosts add it to `plugins`. |
| `@justanarthur/payload-imagehash-plugin` | `plugins/imagehash` | [README](plugins/imagehash/README.md) | Automatic Blurhash / Thumbhash / LQIP encoding of uploaded images. |
| `@justanarthur/payload-plugin-mails` | `plugins/mails` | [README](plugins/mails/README.md) | Design mails, personalise them per contact and send them one by one through Resend or SMTP, with approval, opt-out and country rules. Standalone: hosts add it to `plugins`. |
| `@justanarthur/payload-plugin-seo` | `plugins/seo` | [README](plugins/seo/README.md) | Meta title, description, image and preview fields, with auto-generation hooks and a built-in OpenAI fallback. |
| `@justanarthur/payload-plugin-translator` | `plugins/translate` | [README](plugins/translate/README.md) | Automatic localization via Google, OpenAI, LibreTranslate, or custom resolvers. |
| `@justanarthur/payload-storage-openinary` | `plugins/storage-openinary` | [README](plugins/storage-openinary/README.md) | Storage adapter that keeps upload collections on a self-hosted Openinary server. Standalone: hosts add it to `plugins`. |
| `demo` | `demo` | [README](demo/README.md) | Private showcase app for `@justanarthur/payload-www` (not published). |

`packages/payload-www` lists the three plugins as `peerDependencies`, so a host app installs them
next to it; inside the monorepo Bun's workspace links resolve them to the local source, and the
`demo` app pulls in all four with `workspace:*`. The SEO plugin in turn peers on
`@justanarthur/payload-www` for its `/metadata` helpers.

```mermaid
flowchart TB
  demo["demo/ (private app)"] -->|"workspace:* (all four)"| www[packages/payload-www]
  www -. peer .-> seo[plugins/seo]
  www -. peer .-> tr[plugins/translate]
  www -. peer .-> ih[plugins/imagehash]
  seo -. "peer: /metadata" .-> www
```

## Integrating into a host app

The package composes a complete Payload config for you. The minimum integration in a host's
`payload.config.ts`:

```ts
import { buildConfig } from 'payload'
import { createWWWConfig } from '@justanarthur/payload-www/config'
import { blocks } from '@/components/blocks'

const { withWWWConfig } = createWWWConfig()

export default buildConfig(withWWWConfig({
  blocks,
  collections: (defaults) => [...defaults, Media, Users],
  globals: (defaults) => defaults,
  defaultPluginsConfigs: {
    seo:       (d) => ({ ...d, collections: ['pages', 'posts'] }),
    imageHash: (d) => ({ ...d, algorithm: 'lqip-modern' }),
    translator: (d) => ({ ...d, autoTranslate: true, collections: ['pages', 'posts'], globals: ['header', 'footer'] })
  },
  // ...rest of your Payload config
}))
```

Then mount the lib's Next.js page renderers in `app/(frontend)/[locale]/`:

```ts
// app/(frontend)/[locale]/layout.tsx
import { createRootLayoutExports } from '@justanarthur/payload-www/render-pages'
const { default: RootLayout, generateStaticParams } = createRootLayoutExports(
  { config: import('@payload-config').then(m => m.default), importMap, routing },
  { getServerSideURL }
)
export default RootLayout
export { generateStaticParams }

// app/(frontend)/[locale]/[[...slug]]/page.tsx — Pages home + catch-all
import { createCollectionPageExports } from '@justanarthur/payload-www/render-pages'
const { default: Page, generateMetadata, generateStaticParams, generateSitemap } =
  createCollectionPageExports(
    { config, importMap, routing, slugShape: 'catch-all' },
    { getServerSideURL }
  )
export default Page
export { generateMetadata, generateStaticParams, generateSitemap }
```

The canonical, fully-wired integration lives in the host repo's `apps/www/payload.config.ts` — use
that as the working reference. See
[`packages/payload-www/README.md`](packages/payload-www/README.md) for the full API surface,
plugin knobs, and migration notes from older versions.

## Development

```bash
bun install            # install all workspace dependencies

# per package (run from the package directory)
bun run build          # build with bunup
bun run test           # vitest
bun run typecheck      # tsc --noEmit (where available)
```

The demo app:

```bash
cd demo
bun run dev            # next dev
bun run seed           # seed the local sqlite database
```

## Release automation

CI/CD is powered by
[just-github-actions-n-workflows](https://github.com/justAnArthur/just-github-actions-n-workflows).
Two workflows live in [`.github/workflows/`](.github/workflows):

- **`bump-version`** — on push to `main`, reads conventional-commit scopes, bumps the matching
  package versions, and creates annotated git tags (e.g. `@justanarthur/payload-plugin-seo@1.3.11`)
  carrying their deploy targets.
- **`publish-npm-on-tag`** — on a version-tag push, builds the tagged package and publishes it to
  npm with a GitHub release.

Project settings live in [`.justactions.yml`](.justactions.yml); installed workflow versions are
tracked in [`.github/workflows/.toolkit-lock.json`](.github/workflows/.toolkit-lock.json).

### Commit scopes → packages

A commit's scope decides which package is bumped. The mapping is declared per package under
`properties.gitCommitScopeRelatedNames`:

| package | commit scopes |
|---|---|
| `@justanarthur/payload-www` | `payload-www`, `render`, `revalidation`, `www` |
| `@justanarthur/payload-plugin-guide` | `guide`, `plugin-guide` |
| `@justanarthur/payload-imagehash-plugin` | `imagehash`, `imghash`, `blurhash`, `thumbhash` |
| `@justanarthur/payload-plugin-mails` | `mails`, `plugin-mails` |
| `@justanarthur/payload-plugin-seo` | `seo` |
| `@justanarthur/payload-plugin-translator` | `translate`, `translator`, `translation` |
| `@justanarthur/payload-storage-openinary` | `storage-openinary`, `openinary` |

For example, `feat(seo): ...` bumps `@justanarthur/payload-plugin-seo`. Plugins build before
`payload-www` via their lower `properties.priority`.

**A scope resolves by manifest `name` first, then by these aliases** — `findManifestByName`
returns the first manifest where `name === scope`, and only then checks
`gitCommitScopeRelatedNames`. So an alias that collides with some other package's `name`
silently bumps the wrong package. This happened once: the workspace root was named
`payload-www`, so `feat(payload-www): ...` bumped the root instead of the library and
published it to npm. The root is now `payload-www-workspace` and `private: true`. Never give a
manifest a `name` that is also another manifest's alias.

To be certain which package you are bumping, scope by its full name —
`feat(@justanarthur/payload-www): ...` — or dispatch the workflow manually with
`bump_manifest_names`.

### Version levels

The level comes from the commit **type** alone:

| type | level |
|---|---|
| `feat`, `perf` | minor |
| `fix`, `chore`, `docs`, `style`, `refactor`, `test`, `build`, `ci`, `revert` | patch |
| `BREAKING-CHANGE` | **major** |

A major needs the literal type `BREAKING-CHANGE`, e.g.
`BREAKING-CHANGE(@justanarthur/payload-www): drop config from the page factories`.

**A `!` marker does not work.** `feat!(scope):` parses but the flag is discarded — the parser
captures it and `CommitItem` never carries it. And `feat(scope)!:` fails the parser's regex
outright, so the whole commit is skipped and contributes no bump at all. A `BREAKING CHANGE:`
footer is likewise ignored. Use the `BREAKING-CHANGE` type, or a manual dispatch with
`bump_type: major`.

### Deploy targets

Targets are auto-detected per package: a package is published to **npm** when `private` is not
`true`. The `demo` app is `private: true`, so it is never published.

### Required secrets

Set these in **Settings → Secrets and variables → Actions**:

| secret | used for |
|---|---|
| `GH_TOKEN` | pushing tags and creating GitHub releases (needs `contents:write`) |
| `NPM_TOKEN` | publishing to the npm registry |

## License

Per package, as declared in each `package.json`: `@justanarthur/payload-plugin-seo` and
`@justanarthur/payload-plugin-translator` are MIT, `@justanarthur/payload-imagehash-plugin` is
Unlicense. `@justanarthur/payload-www` and the rest of the repo are MIT ([LICENSE](LICENSE)).
