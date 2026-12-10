import type { GuideChapterContentProps } from '@justanarthur/payload-plugin-guide/types'

/** A host chapter given as a component path: it gets the admin language and the site info. */
export const DemoChapter = ({ guideLanguage, site }: GuideChapterContentProps) =>
  guideLanguage === 'sk'
    ? (
      <p>
        Demo má bloky <strong>Content</strong>, <strong>Media</strong> a <strong>CTA</strong>. Kolekcií v menu: {site.collections.length}.
      </p>
    )
    : (
      <p>
        The demo has three blocks: <strong>Content</strong>, <strong>Media</strong> and <strong>CTA</strong>. Collections in the menu: {site.collections.length}.
      </p>
    )
