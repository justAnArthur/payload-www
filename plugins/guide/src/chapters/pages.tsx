import type { BuiltInChapter } from './resolve'
import { shot } from './figure'

export const pages: BuiltInChapter = {
  id: 'pages',
  title: { en: 'Pages and blocks', sk: 'Stránky a bloky' },
  content: {
    en: (ctx) => {
      const { Callout, Heading, Kbd, Steps } = ctx.ui
      return (
        <>
          <p>
            A page is built from <strong>blocks</strong>: sections stacked from top to bottom, such as a text section, an
            image, a gallery or a call to action. You choose which blocks a page has and in what order; the website takes
            care of how they look.
          </p>
          {shot(ctx, 'edit-blocks', 'A page in the edit screen: its blocks stacked one under another.')}
          <Heading level={3}>Add a block</Heading>
          <Steps
            steps={[
              <>Open the page and scroll to its blocks.</>,
              <>Click the <strong>Add</strong> button under the last block (or the <Kbd>+</Kbd> between two blocks).</>,
              <>Pick the block type from the list and fill in its fields.</>,
              <>Save, or save a draft, to keep the change.</>
            ]}
          />
          <Heading level={3}>Move, copy and remove blocks</Heading>
          <p>
            Drag a block by its handle on the left to move it, or open its <Kbd>⋯</Kbd> menu
            for <strong>{ctx.t('general:moveUp')}</strong>, <strong>{ctx.t('general:duplicate')}</strong> and{' '}
            <strong>{ctx.t('general:remove')}</strong>. Click a block's title bar to fold it away while you work on others.
          </p>
          <Heading level={3}>Title and address</Heading>
          <p>
            The <strong>slug</strong> in the sidebar is the page's address: <code>about-us</code> becomes{' '}
            <code>/about-us</code>. It is filled from the title for a new page.
          </p>
          <Callout tone="warning" title="Changing an address breaks old links">
            <p>Links from other websites, search results and printed material still point to the old address. Change a slug only when you have to.</p>
          </Callout>
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading, Kbd, Steps } = ctx.ui
      return (
        <>
          <p>
            Stránka sa skladá z <strong>blokov</strong>: sekcií poukladaných zhora nadol, napríklad text, obrázok, galéria
            alebo výzva na akciu. Vy určujete, ktoré bloky stránka má a v akom poradí; o ich vzhľad sa postará web.
          </p>
          {shot(ctx, 'edit-blocks', 'Stránka na obrazovke úprav: bloky jeden pod druhým.')}
          <Heading level={3}>Pridanie bloku</Heading>
          <Steps
            steps={[
              <>Otvorte stránku a posuňte sa k jej blokom.</>,
              <>Kliknite na tlačidlo <strong>Pridať</strong> pod posledným blokom (alebo na <Kbd>+</Kbd> medzi dvoma blokmi).</>,
              <>Zo zoznamu vyberte typ bloku a vyplňte jeho polia.</>,
              <>Zmenu uložte alebo uložte ako návrh.</>
            ]}
          />
          <Heading level={3}>Presun, kópia a odstránenie bloku</Heading>
          <p>
            Blok presuniete potiahnutím za úchyt vľavo alebo cez jeho ponuku <Kbd>⋯</Kbd>, kde nájdete
            aj <strong>{ctx.t('general:moveUp')}</strong>, <strong>{ctx.t('general:duplicate')}</strong> a{' '}
            <strong>{ctx.t('general:remove')}</strong>. Kliknutím na záhlavie bloku ho zbalíte, kým pracujete na ostatných.
          </p>
          <Heading level={3}>Názov a adresa</Heading>
          <p>
            <strong>Slug</strong> v bočnom paneli je adresa stránky: z <code>o-nas</code> bude <code>/o-nas</code>. Pri novej
            stránke sa vyplní z názvu.
          </p>
          <Callout tone="warning" title="Zmena adresy pokazí staré odkazy">
            <p>Odkazy z iných webov, výsledky vyhľadávania aj tlačené materiály stále vedú na starú adresu. Slug meňte, len keď je to nutné.</p>
          </Callout>
        </>
      )
    }
  }
}
