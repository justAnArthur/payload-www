import { defineConfig, type DefineConfigItem } from 'bunup'

export default defineConfig({
  entry: ['src/exports/**/*.ts'],
  format: ['esm'],
  external: [/^node:/, /^@payloadcms\//, /^@react-email\//, /^nodemailer/, /^react($|\/)/, /^react-dom/, /^payload($|\/)/],
  clean: true,
  dts: { inferTypes: true },
  sourceBase: './src/exports',
  // without `development: false` bunup emits `jsxDEV`, which production Next.js lacks
  jsx: {
    runtime: 'automatic',
    importSource: 'react',
    development: false
  }
}) as DefineConfigItem
