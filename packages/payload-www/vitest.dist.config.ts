import { defineConfig } from 'vitest/config'

// checks on the built package (run after `bun run build`): what a host imports, not src/
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests-dist/**/*.spec.ts'],
    testTimeout: 60_000,
    pool: 'forks',
    // inlined so the tests can mock its `server-only` import
    server: { deps: { inline: ['@pro-laico/payload-revalidate'] } }
  }
})
