import type { BuiltInChapter } from './resolve'
import { shot } from './figure'

export const seo: BuiltInChapter = {
  id: 'seo',
  title: { en: 'Search engines (SEO)', sk: 'Vyhľadávače (SEO)' },
  appliesTo: (site) => [...site.collections, ...site.globals].some(({ seo }) => seo),
  content: {
    en: (ctx) => {
      const { Callout, Heading } = ctx.ui
      const covered = [...ctx.site.collections, ...ctx.site.globals].filter(({ seo }) => seo).map(({ label }) => label)
      return (
        <>
          <p>
            The <strong>SEO</strong> fields decide how a page looks in Google results and when someone shares its link.
            {covered.length > 0 && <> They are on: {covered.join(', ')}.</>}
          </p>
          {shot(ctx, 'seo', 'The SEO fields with the length indicators and the search result preview.')}
          <Heading level={3}>The fields</Heading>
          <ul>
            <li><strong>Title</strong>: 50–60 characters. Say what the page is about; the website adds its own name.</li>
            <li><strong>Description</strong>: 100–150 characters. One or two sentences that make people want to click.</li>
            <li><strong>Image</strong>: shown when the link is shared on social networks and in messages. A landscape picture, ideally 1200 × 630 px.</li>
          </ul>
          <p>
            The bar under each field turns green when the length is right, and the preview shows the result as a search
            engine would.
          </p>
          <Callout tone="tip" title="Let it write a first draft">
            <p>The <strong>Generate</strong> button, where it is available, writes a title and description from the page content. Read it and adjust it before you publish.</p>
          </Callout>
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading } = ctx.ui
      const covered = [...ctx.site.collections, ...ctx.site.globals].filter(({ seo }) => seo).map(({ label }) => label)
      return (
        <>
          <p>
            Polia <strong>SEO</strong> určujú, ako stránka vyzerá vo výsledkoch Googlu a keď niekto zdieľa jej odkaz.
            {covered.length > 0 && <> Nájdete ich v: {covered.join(', ')}.</>}
          </p>
          {shot(ctx, 'seo', 'Polia SEO s ukazovateľmi dĺžky a náhľadom výsledku vyhľadávania.')}
          <Heading level={3}>Polia</Heading>
          <ul>
            <li><strong>Titulok</strong>: 50 – 60 znakov. Povedzte, o čom stránka je; názov webu sa pridá sám.</li>
            <li><strong>Popis</strong>: 100 – 150 znakov. Jedna-dve vety, na ktoré sa oplatí kliknúť.</li>
            <li><strong>Obrázok</strong>: zobrazí sa pri zdieľaní odkazu na sociálnych sieťach a v správach. Na šírku, ideálne 1200 × 630 px.</li>
          </ul>
          <p>
            Pruh pod poľom zozelenie, keď je dĺžka správna, a náhľad ukáže výsledok tak, ako ho uvidí vyhľadávač.
          </p>
          <Callout tone="tip" title="Nechajte si napísať prvý návrh">
            <p>Tlačidlo <strong>Generate</strong> (ak je k dispozícii) napíše titulok a popis z obsahu stránky. Pred zverejnením ich prečítajte a upravte.</p>
          </Callout>
        </>
      )
    }
  }
}
