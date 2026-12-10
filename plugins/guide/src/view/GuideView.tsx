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
import { guideStyles } from '../generated/styles'
import { localize, strings, toGuideLanguage } from '../i18n'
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
    return <Content guideLanguage={ctx.guideLanguage} language={ctx.language} site={ctx.site}/>
  }
  return content
}

export const GuideView = async ({ initPageResult, params, searchParams }: AdminViewServerProps) => {
  const { req, permissions, visibleEntities, locale } = initPageResult
  const { payload } = req
  const adminRoute = payload.config.routes.admin
  const options = payload.config.custom?.guide as ResolvedGuideOptions | undefined
  if (!options) throw new Error(`${PACKAGE_NAME}: GuideView is mounted but guidePlugin() is not in the config's plugins.`)

  // custom admin views are public unless they check the user themselves
  if (!req.user) {
    const here = formatAdminURL({ adminRoute, path: options.path })
    redirect(`${formatAdminURL({ adminRoute, path: '/login' })}?redirect=${encodeURIComponent(here)}`)
  }

  const language = req.i18n.language
  const guideLanguage = toGuideLanguage(language)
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
    (hidden) => (typeof hidden === 'function' ? Boolean(hidden({ user: req.user })) : hidden === true)
  )

  const ui = resolveUI(options, payload.importMap)
  const apiRoute = payload.config.routes.api

  const figure = (id: FigureId) => {
    const host = options.figures?.[id]
    if (host) {
      return { src: host.src, alt: host.alt ? localize(host.alt, language) : id, width: host.width, height: host.height }
    }
    const bundled = bundledFigures[id]
    if (!bundled) return undefined
    return { src: `${apiRoute}${ASSETS_ENDPOINT}/${id}.webp`, alt: id, ...bundled }
  }

  const ctx: GuideRenderContext = { ui, language, guideLanguage, site, figure, adminRoute, t }
  const chapters = resolveChapters(builtInChapters, options, site)
  const title = localize(options.label, language)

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
      <style href={PACKAGE_NAME} precedence="default">{guideStyles}</style>
      <Gutter>
        <div className={ROOT_CLASS} lang={language} style={themeStyle(options.theme) as CSSProperties}>
          <GuideLayout
            intro={options.intro ? localize(options.intro, language) : text.intro}
            language={language}
            title={title}
            toc={<GuideToc items={chapters.map(({ id, title: chapterTitle }) => ({ id, title: localize(chapterTitle, language) }))} title={text.contents}/>}
          >
            {chapters.map((chapter, index) => (
              <GuideChapter id={chapter.id} index={index + 1} key={chapter.id} title={localize(chapter.title, language)}>
                {renderContent(localize(chapter.content, language), ctx, payload.importMap, chapter.id)}
              </GuideChapter>
            ))}
          </GuideLayout>
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
