// build-workspace-deps.mjs
// Builds the workspace packages this package imports (its dependencies and peerDependencies that
// live in this monorepo), so code that loads the built dist, like tests-dist/, finds their dist
// too. A fresh checkout (the publish job) has none: Bun links the workspace siblings, but their
// dist/ is gitignored, and the publish job only builds the package it publishes.
//
// The list comes from package.json, so a new sibling peer is built without editing this script.
// `bun run --filter` runs the builds in workspace dependency order.

import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

const pkg = readJson('package.json')
const root = resolve('../..')
const { workspaces = [] } = readJson(join(root, 'package.json'))

// the root's workspace patterns are plain directories or `dir/*`
const workspaceDirs = workspaces.flatMap((pattern) => {
  if (!pattern.endsWith('/*')) return [join(root, pattern)]
  const parent = join(root, pattern.slice(0, -2))
  return readdirSync(parent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(parent, entry.name))
})

const workspacePackages = new Map(
  workspaceDirs
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .map((dir) => {
      const manifest = readJson(join(dir, 'package.json'))
      return [manifest.name, manifest]
    })
)

const imported = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })
const deps = imported.filter((name) => workspacePackages.has(name) && name !== pkg.name)

const unbuildable = deps.filter((name) => !workspacePackages.get(name).scripts?.build)
if (unbuildable.length) {
  throw new Error(`[build-workspace-deps] no build script in workspace dependencies: ${unbuildable.join(', ')}`)
}

if (deps.length === 0) {
  console.log('[build-workspace-deps] no workspace dependencies to build')
  process.exit(0)
}

console.log(`[build-workspace-deps] building ${deps.join(', ')}`)
const result = spawnSync('bun', ['run', ...deps.flatMap((name) => ['--filter', name]), 'build'], { stdio: 'inherit' })
if (result.error) throw result.error
process.exit(result.status ?? 1)
