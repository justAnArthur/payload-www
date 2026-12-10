import type { GuideChapterContentProps } from '@justanarthur/payload-plugin-guide/types'

/**
 * A host chapter given as a component path. It gets the guide's render context, including `ui`:
 * the primitives the page uses, so the `Callout` override from the plugin options applies here too.
 */
export const DemoChapter = ({ guideLanguage, site, ui: { Callout } }: GuideChapterContentProps) =>
  guideLanguage === 'sk'
    ? (
      <>
        <p>
          Demo má bloky <strong>Content</strong>, <strong>Media</strong> a <strong>CTA</strong>. Kolekcií v menu: {site.collections.length}.
        </p>
        <Callout tone="info">Táto kapitola pochádza z dema, nie z pluginu.</Callout>
      </>
    )
    : (
      <>
        <p>
          The demo has three blocks: <strong>Content</strong>, <strong>Media</strong> and <strong>CTA</strong>. Collections in the menu: {site.collections.length}.
        </p>
        <Callout tone="info">This chapter comes from the demo, not from the plugin.</Callout>
      </>
    )
