# Changelog

All notable changes to `@justanarthur/payload-imagehash-plugin` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- **Breaking: the `sharp` peer is now `>=0.35.3` (was `0.x`).** The plugin moved from
  `lqip-modern` 2 to 3. lqip-modern 2 pulled in `sharp@^0.33`, which is affected by
  GHSA-wq5f-xc86-pv6w, GHSA-rgj7-g3m4-5g8c and GHSA-f88m-g3jw-g9cj; lqip-modern 3 takes sharp as a
  peer and uses the host's copy. A host on sharp below 0.35.3 gets an unmet-peer warning from pnpm
  or an `ERESOLVE` error from npm: upgrade sharp to `^0.35.5`, and drop any `sharp` override that
  was only there for lqip-modern. The plugin's options, fields and output (blurhash, thumbhash and
  lqip-modern values) are unchanged.
