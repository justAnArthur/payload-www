import { basics } from './basics'
import { forms } from './forms'
import { media } from './media'
import { pages } from './pages'
import { publishing } from './publishing'
import type { BuiltInChapter } from './resolve'
import { seo } from './seo'
import { site } from './site'
import { translations } from './translations'
import { users } from './users'

/** Page order of the built-in chapters. */
export const builtInChapters: BuiltInChapter[] = [basics, site, pages, media, publishing, translations, seo, forms, users]
