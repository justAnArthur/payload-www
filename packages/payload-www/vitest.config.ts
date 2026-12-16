import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // the built seo plugin imports this package back; these tests check src/, so that import gets
  // src/ too, instead of a dist/ that a fresh checkout does not have and an old one has stale
  resolve: {
    alias: [{
      find: /^@justanarthur\/payload-www\/([\w-]+)$/,
      replacement: fileURLToPath(new URL('./src/exports/$1.ts', import.meta.url))
    }]
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.int.spec.ts', 'tests/**/*.spec.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    pool: 'forks',
    // inlined so tests can mock its `server-only` import
    server: { deps: { inline: ['@pro-laico/payload-revalidate'] } }
  }
})
