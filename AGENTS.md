# AGENTS.md — payload-www

You're in a Bun-workspace monorepo that ships a reusable Payload CMS website toolkit (`@justanarthur/payload-www`) plus three companion plugins (SEO, imagehash, translator), an admin guide plugin, a mails plugin and a storage adapter for self-hosted Openinary. There's also a private `demo/` showcase app.

## Where to start

**Integrating a host app?** Read the integration skill first:

- [`.mavis/skills/payload-www/SKILL.md`](.mavis/skills/payload-www/SKILL.md) — the working reference for `createWWWConfig()`, page renderers, sitemap, plugin defaults, and the migration gotchas.

**Editing the lib?** Read its README, then the per-plugin READMEs:

- [packages/payload-www/README.md](packages/payload-www/README.md) — the public API surface, options tables, and what's currently wired into `createWWWConfig`.
- [plugins/seo/README.md](plugins/seo/README.md) — `seoPlugin` + the `meta` field.
- [plugins/imagehash/README.md](plugins/imagehash/README.md) — `imageHashPlugin` + the three algorithms.
- [plugins/translate/README.md](plugins/translate/README.md) — `translator` + the four resolvers (Google / OpenAI / Libre / copy).
- [plugins/guide/README.md](plugins/guide/README.md) — `guidePlugin` editor how-to page (not wired into `createWWWConfig`; hosts add it to `plugins`).
- [plugins/mails/README.md](plugins/mails/README.md) — `mailsPlugin` mail design, contacts, approval and sending (not wired into `createWWWConfig`; hosts add it to `plugins`).
- [plugins/storage-openinary/README.md](plugins/storage-openinary/README.md) — `openinaryStorage` storage adapter (not wired into `createWWWConfig`; hosts add it to `plugins`).

**Just browsing?** The top-level [README.md](README.md) has the workspace overview + release flow.

## Hard rules for editing this monorepo

- **Source of truth is `package.json#exports`**, not the README's "Public API" table. If a symbol isn't in `exports`, it's not importable from a host app.
- **Cross-plugin deps are `peerDependencies`, not `dependencies` with `file:` links.** The three sibling plugins (`seo`, `translate`, `imagehash`) are listed in `packages/payload-www/package.json#peerDependencies` with version ranges — not in `dependencies` with `file:` paths. Why: `file:` deps in a published package.json break downstream npm installs (npm tries to resolve `file:../../plugins/X` relative to the user's project root, not the published package's origin). Local monorepo dev still resolves them via Bun's workspace symlinks. When you bump a plugin version, update the matching `peerDependencies` range in `packages/payload-www/package.json` to match.
- **Each plugin builds before `payload-www`** — enforced by `properties.priority` in `package.json`. Don't reorder the build.
- **The CHANGELOG is updated per package.** When you ship a behaviour change, edit `packages/payload-www/CHANGELOG.md` (and the plugin's `CHANGELOG.md` if it has one), not the README's prose.
- **`bunup.config.ts` + `src/exports/*.ts` is the build pattern.** Each subpath in `package.json#exports` has a matching `src/exports/<name>.ts` shim that re-exports from `src/`. When you add a new public subpath, add the shim in the same PR.

## Root-cause fixes, never workarounds

- **Fix a problem where it's caused, not where it shows.** A workaround that only makes a symptom or a check go away is not a fix.
- **Fix it in the owning layer, release it, then upgrade the hosts.** A bug a host app hits in `createWWWConfig()` or a plugin is fixed here and published; camasys, uteg-www and infinity-forwarding-www then bump. A bug in Payload or Next.js goes upstream (or gets a documented option hook here), never a copied or forked file in this repo or a host.
- **A lib change keeps its public API, look and behaviour identical.** `package.json#exports`, option defaults and rendered output stay the same unless the CHANGELOG says otherwise; prove it with before/after (tests, the `demo/` app).
- **Fail closed.** No silent config fallbacks and no empty secret defaults (a translator or storage key that's missing throws at start). A migration or hook that can't do its work throws instead of skipping.
- **No silencing.** No bare `biome-ignore`/`eslint-disable`, `@ts-expect-error` or `as any`, no skipped tests, no waivers or relaxed checks just to get green.
- **Don't tune for the metric; fix what it measures.**
- **Previews never touch production data or storage; secrets are scoped; TLS is verified.**
- **If the right fix is bigger or elsewhere, propose it first.** If a temporary shortcut is unavoidable, name it in the PR and open an issue to remove it.
- **Every PR gets an independent review against these rules before merge.**

The `integrity` standards pack ([justAnArthur/standards-justanarthur](https://github.com/justAnArthur/standards-justanarthur)) checks several of these automatically.

## What this repo is NOT

- Not a Next.js-only constraint — Payload itself is framework-agnostic; the renderer in `src/render/pages/` is App Router-specific but the rest of the lib (collections, hooks, fields, metadata, plugins) is not.
- Not a one-host project — the lib is consumed by `camasys` (UTG) and potentially other UTG web apps. Don't add app-specific behaviour to the lib. Extend it via the documented option hooks (`extraFields`, `_options.additionalTraverseRichText`, `defaultPluginsConfigs`).
- Not a published demo — `demo/` is private, never published to npm. It's for local development only.

## Release flow quick reference

```bash
# per-package (run inside the package dir)
bun run build      # bunup + (for payload-www) scripts/strip-createRequire.mjs
bun run typecheck
bun run test
bun run test:dist  # payload-www, after build: checks on the built dist (builds the sibling plugins first)

# monorepo
bun install        # at repo root — refreshes file: links
```

Tags follow `<package-name>@<version>` (e.g. `@justanarthur/payload-plugin-seo@1.3.11`). The
`bump-version` workflow reads conventional-commit scopes to decide which package(s) to bump — see
the top-level README's "Commit scopes → packages" table.