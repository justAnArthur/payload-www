import type { BuiltInChapter } from './resolve'
import { shot } from './figure'

export const basics: BuiltInChapter = {
  id: 'basics',
  title: { en: 'Getting around the admin', sk: 'Orientácia v administrácii' },
  content: {
    en: (ctx) => {
      const { Callout, Heading, Kbd } = ctx.ui
      return (
        <>
          <p>
            The admin is where you change the website. Sign in at <a href={ctx.adminRoute}>{ctx.adminRoute}</a> with
            your e-mail and password. Everything you can edit is in the menu on the left.
          </p>
          <ul>
            <li><strong>Collections</strong> are lists of similar things: pages, posts, images. Open one to see all its entries.</li>
            <li><strong>Globals</strong> are single settings shared by the whole site, such as the header, the footer or contact details.</li>
          </ul>
          {shot(ctx, 'dashboard', 'The dashboard: the menu on the left, your collections and globals on the right.')}
          <Heading level={3}>Lists</Heading>
          <p>
            A collection opens as a list. Use the search box to find an entry by its title, <strong>{ctx.t('general:filters')}</strong> to
            narrow the list and <strong>{ctx.t('general:columns')}</strong> to choose what the table shows. Click a row to open it, or{' '}
            <Kbd>{ctx.t('general:createNew')}</Kbd> to add an entry.
          </p>
          {shot(ctx, 'list-view', 'A collection list with search, filters and the Create new button.')}
          <Heading level={3}>The edit screen</Heading>
          <p>
            An entry opens in the edit screen: its fields in the middle, details such as the URL slug and the status in the
            sidebar on the right, and the save and publish buttons at the top. <Kbd>Ctrl</Kbd>+<Kbd>S</Kbd> (<Kbd>⌘</Kbd>+<Kbd>S</Kbd> on
            a Mac) saves too.
          </p>
          <Callout tone="tip" title="Nothing is lost by looking">
            <p>Opening and browsing changes nothing. The website only changes when you save or publish.</p>
          </Callout>
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading, Kbd } = ctx.ui
      return (
        <>
          <p>
            V administrácii upravujete web. Prihlásite sa na adrese <a href={ctx.adminRoute}>{ctx.adminRoute}</a> svojím
            e-mailom a heslom. Všetko, čo môžete upravovať, nájdete v menu vľavo.
          </p>
          <ul>
            <li><strong>Kolekcie</strong> sú zoznamy podobných vecí: stránky, články, obrázky. Po otvorení uvidíte všetky položky.</li>
            <li><strong>Globálne nastavenia</strong> sú jednotlivé nastavenia spoločné pre celý web, napríklad hlavička, päta alebo kontakty.</li>
          </ul>
          {shot(ctx, 'dashboard', 'Úvodná obrazovka: menu vľavo, kolekcie a globálne nastavenia vpravo.')}
          <Heading level={3}>Zoznamy</Heading>
          <p>
            Kolekcia sa otvorí ako zoznam. Vyhľadávaním nájdete položku podľa názvu, tlačidlom <strong>{ctx.t('general:filters')}</strong> zoznam
            zúžite a v ponuke <strong>{ctx.t('general:columns')}</strong> vyberiete, čo tabuľka ukazuje. Kliknutím na riadok položku otvoríte, tlačidlom{' '}
            <Kbd>{ctx.t('general:createNew')}</Kbd> pridáte novú.
          </p>
          {shot(ctx, 'list-view', 'Zoznam kolekcie s vyhľadávaním, filtrami a tlačidlom na vytvorenie novej položky.')}
          <Heading level={3}>Obrazovka úprav</Heading>
          <p>
            Položka sa otvorí na obrazovke úprav: polia v strede, údaje ako adresa (slug) a stav v bočnom paneli vpravo a
            tlačidlá na uloženie a zverejnenie hore. Uložiť sa dá aj skratkou <Kbd>Ctrl</Kbd>+<Kbd>S</Kbd> (na Macu <Kbd>⌘</Kbd>+<Kbd>S</Kbd>).
          </p>
          <Callout tone="tip" title="Prezeraním nič nepokazíte">
            <p>Otváranie a prezeranie nič nemení. Web sa zmení až po uložení alebo zverejnení.</p>
          </Callout>
        </>
      )
    }
  }
}
