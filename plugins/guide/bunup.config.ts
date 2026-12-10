import { defineConfig, type DefineConfigItem } from 'bunup'

export default defineConfig({
  entry: ['src/exports/*'],
  format: ['esm'],
  // peers stay imports; the rsc entry imports the client entry by name so its `use client` banner stays intact
  external: [/^node:/, /^@payloadcms\//, /^@justanarthur\//, /^next(\/|$)/, /^react($|\/)/, /^react-dom/, /^payload($|\/)/],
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
