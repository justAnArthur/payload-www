import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    // the server entry imports the client entry by package name, as in the build
    alias: { '@justanarthur/payload-plugin-guide/client': fileURLToPath(new URL('./src/exports/client.ts', import.meta.url)) }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.{ts,tsx}'],
    maxWorkers: 4
  }
})
