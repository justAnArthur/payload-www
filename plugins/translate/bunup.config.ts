import { defineConfig, type DefineConfigItem } from 'bunup'
import { exports } from 'bunup/plugins'

import { linkExtractedCss } from './scripts/linkExtractedCss'

export default defineConfig({
  entry: [
    'src/exports/*',
    'src/exports/resolvers/*'
  ],
  format: ['esm'],
  // the rsc entry imports the client entry by name so its `use client` banner stays intact
  external: ['@justanarthur/payload-plugin-translator/client'],
  clean: true,
  dts: { inferTypes: true },
  sourceBase: './src/exports',
  // Defense-in-depth for JSX runtime: bunup picks jsx-dev vs jsx based on
  // NODE_ENV. The build script in package.json sets NODE_ENV=production,
  // which is the actual switch. The `development: false` here mirrors what
  // the seo plugin does, in case future bunup versions start honoring it.
  jsx: {
    runtime: 'automatic',
    importSource: 'react',
    development: false
  },
  plugins: [
    exports({
    }),
    // the client entry imports its own client.css, so hosts get styled components with no setup
    linkExtractedCss()
  ]
}) as DefineConfigItem
