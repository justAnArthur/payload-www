# Changelog

All notable changes to `@justanarthur/payload-imagehash-plugin` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [4.0.1]

### Security

- **`minimatch` moves from `^10.0.1` to `^11.0.12`.** Every 10.x release is affected by
  GHSA-g3hv-75wg-m249 (globparts amplification) and GHSA-c859-jr93-m5j4 (`escape()` output), and
  neither has a 10.x fix, so a host's `pnpm audit --prod` reported them through this plugin. 11.0.12
  is also past the 11.x-only GHSA-cf2h-pxjq-68xw, GHSA-hqmv-qgp3-jx75 and GHSA-3924-r96c-gp9w. The
  plugin only calls `new Minimatch(pattern).match(mimeType)`, which minimatch 11 keeps, so
  `mimeTypePattern` matches as before with one exception: an extglob such as `image/!(svg+xml)`
  no longer matches the empty subtype `image/`, the same as `image/*` never did. A new test pins
  the matching for the default `image/*` and for brace, extglob, class, negation and wildcard
  patterns.

## [4.0.0]

### Changed

- **Breaking: the `sharp` peer is now `>=0.35.3` (was `0.x`).** The plugin moved from
  `lqip-modern` 2 to 3. lqip-modern 2 pulled in `sharp@^0.33`, which is affected by
  GHSA-wq5f-xc86-pv6w, GHSA-rgj7-g3m4-5g8c and GHSA-f88m-g3jw-g9cj; lqip-modern 3 takes sharp as a
  peer and uses the host's copy. A host on sharp below 0.35.3 gets an unmet-peer warning from pnpm
  or an `ERESOLVE` error from npm: upgrade sharp to `^0.35.5`, and drop any `sharp` override that
  was only there for lqip-modern. The plugin's options, fields and output (blurhash, thumbhash and
  lqip-modern values) are unchanged.
