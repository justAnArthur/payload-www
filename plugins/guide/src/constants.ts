export const PACKAGE_NAME = '@justanarthur/payload-plugin-guide'
export const DEFAULT_PATH = '/guide'
/** Class on the guide's root element; every rule of the bundled stylesheet is scoped under it. */
export const ROOT_CLASS = 'pg-guide'
/** Payload endpoint (under `/api`) that serves the bundled screenshots. */
export const ASSETS_ENDPOINT = '/guide/assets'
/** Ids of the built-in chapters, in page order. `chapters/index.ts` must list them in this order. */
export const BUILT_IN_CHAPTER_IDS = ['basics', 'site', 'pages', 'media', 'publishing', 'translations', 'seo', 'forms', 'users'] as const
