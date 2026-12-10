import type { GuideRenderContext, SiteEntity } from '../types'
import type { BuiltInChapter } from './resolve'

const copy = {
  en: {
    intro: 'This chapter is generated from the website\'s own setup, so it is always current.',
    collections: 'Collections',
    globals: 'Global settings',
    name: 'Name',
    drafts: 'Drafts',
    translated: 'Translated',
    seo: 'SEO',
    yes: 'yes',
    no: '—',
    languages: 'Languages',
    defaultLanguage: 'source language',
    single: 'The website has one language.',
    none: 'None.'
  },
  sk: {
    intro: 'Táto kapitola sa vytvára z nastavenia samotného webu, takže je vždy aktuálna.',
    collections: 'Kolekcie',
    globals: 'Globálne nastavenia',
    name: 'Názov',
    drafts: 'Návrhy',
    translated: 'Preklad',
    seo: 'SEO',
    yes: 'áno',
    no: '—',
    languages: 'Jazyky',
    defaultLanguage: 'zdrojový jazyk',
    single: 'Web má jeden jazyk.',
    none: 'Žiadne.'
  }
}

const EntityTable = ({ ctx, entities }: { ctx: GuideRenderContext; entities: SiteEntity[] }) => {
  const t = copy[ctx.guideLanguage]
  if (entities.length === 0) return <p>{t.none}</p>
  const showTranslated = ctx.site.translator.enabled
  const showSeo = entities.some(({ seo }) => seo)
  const mark = (value: boolean) => <span role="img" aria-label={value ? t.yes : t.no}>{value ? '✓' : t.no}</span>
  return (
    <div className="guide-table">
      <table>
        <thead>
          <tr>
            <th scope="col">{t.name}</th>
            <th scope="col">{t.drafts}</th>
            {showTranslated && <th scope="col">{t.translated}</th>}
            {showSeo && <th scope="col">{t.seo}</th>}
          </tr>
        </thead>
        <tbody>
          {entities.map((entity) => (
            <tr key={entity.slug}>
              <td>
                <strong>{entity.label}</strong>
                {entity.group && <span className="guide-muted"> · {entity.group}</span>}
              </td>
              <td>{mark(entity.drafts)}</td>
              {showTranslated && <td>{mark(entity.translated)}</td>}
              {showSeo && <td>{mark(entity.seo)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const render = (ctx: GuideRenderContext) => {
  const { Heading } = ctx.ui
  const t = copy[ctx.guideLanguage]
  const { site } = ctx
  return (
    <>
      <p>{t.intro}</p>
      <Heading level={3}>{t.collections}</Heading>
      <EntityTable ctx={ctx} entities={site.collections}/>
      <Heading level={3}>{t.globals}</Heading>
      <EntityTable ctx={ctx} entities={site.globals}/>
      <Heading level={3}>{t.languages}</Heading>
      {site.locales.length > 1
        ? (
          <ul>
            {site.locales.map(({ code, label }) => (
              <li key={code}>
                <strong>{label}</strong> <code>{code}</code>
                {code === site.defaultLocale && <span className="guide-muted"> · {t.defaultLanguage}</span>}
              </li>
            ))}
          </ul>
        )
        : <p>{t.single}</p>}
    </>
  )
}

export const site: BuiltInChapter = {
  id: 'site',
  title: { en: 'Your website', sk: 'Váš web' },
  content: render
}
