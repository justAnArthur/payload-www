import { Toc } from '@justanarthur/payload-plugin-guide/client'
import { getTranslation } from '@payloadcms/translations'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps, ImportMap } from 'payload'
import { formatAdminURL, getFromImportMap } from 'payload/shared'
import type { ComponentType, CSSProperties, ReactNode } from 'react'

import { builtInChapters } from '../chapters'
import { resolveChapters } from '../chapters/resolve'
import { ASSETS_ENDPOINT, PACKAGE_NAME, ROOT_CLASS } from '../constants'
import { bundledFigures } from '../generated/figures'
import { guideBaseStyles, guidePrimitiveStyles } from '../generated/styles'
import { localize, strings } from '../i18n'
import { languagePreference, pickGuideLanguage } from '../language'
import { PRIMITIVE_NAMES, type ResolvedGuideOptions, themeStyle } from '../options'
import { readSiteInfo } from '../siteInfo'
import type {
  FigureId,
  GuideChapterContent,
  GuideChapterContentProps,
  GuideRenderContext,
  GuideUI
} from '../types'
import { Callout } from '../ui/Callout'
import { Chapter } from '../ui/Chapter'
import { Figure } from '../ui/Figure'
import { Heading } from '../ui/Heading'
import { Kbd } from '../ui/Kbd'
import { Layout } from '../ui/Layout'
import { Steps } from '../ui/Steps'

const defaultUI: GuideUI = { Layout, Toc, Chapter, Heading, Callout, Steps, Figure, Kbd }

const fromImportMap = <T,>(importMap: ImportMap, path: string, what: string): T => {
  const component = getFromImportMap<T>({ importMap, PayloadComponent: path, silent: true })
  if (!component) {
    throw new Error(
      `${PACKAGE_NAME}: ${what} "${path}" is not in the import map. Run \`payload generate:importmap\` after changing the guide's options.`
    )
  }
  return component
}

const resolveUI = (options: ResolvedGuideOptions, importMap: ImportMap): GuideUI => {
  const ui = { ...defaultUI } as Record<string, unknown>
  for (const name of PRIMITIVE_NAMES) {
    const path = options.components?.[name]
    if (path) ui[name] = fromImportMap(importMap, path, `components.${name}`)
  }
  return ui as GuideUI
}

const renderContent = (
  content: GuideChapterContent,
  ctx: GuideRenderContext,
  importMap: ImportMap,
  chapterId: string
): ReactNode => {
  if (typeof content === 'function') return content(ctx)
  if (typeof content === 'string') {
    const Content = fromImportMap<ComponentType<GuideChapterContentProps>>(importMap, content, `chapter "${chapterId}" content`)
    return <Content {...ctx}/>
  }
  return content
}

export const GuideView = async ({ initPageResult, params, searchParams }: AdminViewServerProps) => {
  const { req, permissions, visibleEntities, locale } = initPageResult
  const { payload } = req
  const adminRoute = payload.config.routes.admin
  const options = payload.config.custom?.guide as ResolvedGuideOptions | undefined
  if (!options) throw new Error(`${PACKAGE_NAME}: GuideView is mounted but guidePlugin() is not in the config's plugins.`)

  // Payload skips its admin-access redirect for custom views, so the view does it: no user goes to
  // the login, a user who may not use the admin (another auth collection, `access.admin` false) to
  // the unauthorized page
  const { login, unauthorized } = payload.config.admin.routes
  if (!req.user) {
    const here = formatAdminURL({ adminRoute, path: options.path })
    redirect(`${formatAdminURL({ adminRoute, path: login })}?redirect=${encodeURIComponent(here)}`)
  }
  if (!permissions.canAccessAdmin) redirect(formatAdminURL({ adminRoute, path: unauthorized }))

  // `req.locale` is the locale switcher's choice: `?locale=`, else the user's saved preference, else
  // the default. The switcher navigates to `?locale=…`, which renders this view again.
  const adminLanguage = req.i18n.language
  const languages = languagePreference({
    source: options.language,
    contentLocale: req.locale ?? undefined,
    defaultLocale: payload.config.localization ? payload.config.localization.defaultLocale : undefined,
    adminLanguage
  })
  const [requestedLanguage = adminLanguage] = languages
  const guideLanguage = pickGuideLanguage(languages)
  const text = strings[guideLanguage]
  const t = (key: string, vars?: Record<string, unknown>) => (req.t as (key: string, vars?: Record<string, unknown>) => string)(key, vars)

  const site = readSiteInfo(
    payload.config,
    (label, fallback) => {
      if (!label) return fallback
      const translated = getTranslation(label as Parameters<typeof getTranslation>[0], req.i18n)
      // a label may be a React element; the guide only shows text
      return typeof translated === 'string' && translated ? translated : fallback
    },
    // what the nav shows (`admin.hidden` evaluated for this user) and what the user may read
    ({ kind, slug }) =>
      kind === 'collection'
        ? Boolean(visibleEntities.collections.includes(slug) && permissions.collections?.[slug]?.read)
        : Boolean(visibleEntities.globals.includes(slug) && permissions.globals?.[slug]?.read)
  )

  const ui = resolveUI(options, payload.importMap)
  const apiRoute = payload.config.routes.api

  const figure = (id: FigureId) => {
    const host = options.figures?.[id]
    if (host) {
      return { src: host.src, alt: host.alt ? localize(host.alt, languages) : id, width: host.width, height: host.height }
    }
    const bundled = bundledFigures[id]
    if (!bundled) return undefined
    return { src: `${apiRoute}${ASSETS_ENDPOINT}/${id}.webp`, alt: id, ...bundled }
  }

  const ctx: GuideRenderContext = { ui, language: adminLanguage, requestedLanguage, languages, guideLanguage, site, figure, adminRoute, t }
  const chapters = resolveChapters(builtInChapters, options, site)
  const title = localize(options.label, languages)

  const { Layout: GuideLayout, Toc: GuideToc, Chapter: GuideChapter } = ui

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user || undefined}
      visibleEntities={visibleEntities}
    >
      {options.stylesheet !== 'none' && <style href={`${PACKAGE_NAME}/base`} precedence="default">{guideBaseStyles}</style>}
      {options.stylesheet === 'all' && <style href={`${PACKAGE_NAME}/primitives`} precedence="default">{guidePrimitiveStyles}</style>}
      <Gutter>
        <div className={ROOT_CLASS} lang={guideLanguage} style={themeStyle(options.theme) as CSSProperties}>
          <GuideLayout
            intro={options.intro ? localize(options.intro, languages) : text.intro}
            language={guideLanguage}
            title={title}
            toc={<GuideToc items={chapters.map(({ id, title: chapterTitle }) => ({ id, title: localize(chapterTitle, languages) }))} title={text.contents}/>}
          >
            {chapters.map((chapter, index) => (
              <GuideChapter id={chapter.id} index={index + 1} key={chapter.id} title={localize(chapter.title, languages)}>
                {renderContent(localize(chapter.content, languages), ctx, payload.importMap, chapter.id)}
              </GuideChapter>
            ))}
          </GuideLayout>
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
