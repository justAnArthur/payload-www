import type { BuiltInChapter } from './resolve'
import { shot } from './figure'

export const publishing: BuiltInChapter = {
  id: 'publishing',
  title: { en: 'Drafts, preview and publishing', sk: 'Návrhy, náhľad a zverejnenie' },
  content: {
    en: (ctx) => {
      const { Callout, Heading, Kbd, Steps } = ctx.ui
      const withDrafts = [...ctx.site.collections, ...ctx.site.globals].filter(({ drafts }) => drafts)
      return (
        <>
          <p>
            {withDrafts.length > 0
              ? <>Changes can wait as a <strong>draft</strong> until you are happy with them. Drafts are on for: {withDrafts.map(({ label }) => label).join(', ')}.</>
              : <>On this website every save goes live straight away: there are no drafts.</>}
          </p>
          {withDrafts.length > 0 && (
            <>
              <ul>
                <li><Kbd>{ctx.t('version:saveDraft')}</Kbd> keeps your changes in the admin. Visitors still see the published version.</li>
                <li><Kbd>{ctx.t('version:publishChanges')}</Kbd> puts the current version on the website.</li>
              </ul>
              <p>
                The status next to the buttons says where you are: <strong>{ctx.t('version:draft')}</strong> (never published),{' '}
                <strong>{ctx.t('version:published')}</strong>, or <strong>{ctx.t('version:changed')}</strong> (published, with unpublished edits).
              </p>
              {shot(ctx, 'publish', 'The save and publish buttons, with the preview button and the status.')}
              <Heading level={3}>Check it before it goes live</Heading>
              <Steps
                steps={[
                  <>Make your changes and click <Kbd>{ctx.t('version:saveDraft')}</Kbd>.</>,
                  <>Click <Kbd>{ctx.t('version:preview')}</Kbd> to open the page with your draft in a new tab.</>,
                  <>When it looks right, come back and click <Kbd>{ctx.t('version:publishChanges')}</Kbd>.</>
                ]}
              />
              <Heading level={3}>Going back</Heading>
              <p>
                The <strong>{ctx.t('version:versions')}</strong> tab lists every saved version with its date and author.
                Open one and click <strong>{ctx.t('version:restoreThisVersion')}</strong> to bring it back.
              </p>
              <Callout tone="info">
                <p>Restoring creates a new version; nothing in the history is deleted, so you can always go back again.</p>
              </Callout>
            </>
          )}
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading, Kbd, Steps } = ctx.ui
      const withDrafts = [...ctx.site.collections, ...ctx.site.globals].filter(({ drafts }) => drafts)
      return (
        <>
          <p>
            {withDrafts.length > 0
              ? <>Zmeny môžu počkať ako <strong>návrh</strong>, kým s nimi nie ste spokojní. Návrhy sú zapnuté pre: {withDrafts.map(({ label }) => label).join(', ')}.</>
              : <>Na tomto webe sa každé uloženie hneď zverejní: návrhy tu nie sú.</>}
          </p>
          {withDrafts.length > 0 && (
            <>
              <ul>
                <li><Kbd>{ctx.t('version:saveDraft')}</Kbd> uloží zmeny v administrácii. Návštevníci stále vidia zverejnenú verziu.</li>
                <li><Kbd>{ctx.t('version:publishChanges')}</Kbd> dá aktuálnu verziu na web.</li>
              </ul>
              <p>
                Stav pri tlačidlách ukazuje, kde ste: <strong>{ctx.t('version:draft')}</strong> (ešte nezverejnené),{' '}
                <strong>{ctx.t('version:published')}</strong> alebo <strong>{ctx.t('version:changed')}</strong> (zverejnené, s nezverejnenými úpravami).
              </p>
              {shot(ctx, 'publish', 'Tlačidlá na uloženie a zverejnenie, tlačidlo náhľadu a stav.')}
              <Heading level={3}>Kontrola pred zverejnením</Heading>
              <Steps
                steps={[
                  <>Urobte zmeny a kliknite na <Kbd>{ctx.t('version:saveDraft')}</Kbd>.</>,
                  <>Kliknite na <Kbd>{ctx.t('version:preview')}</Kbd>: stránka s vaším návrhom sa otvorí v novej karte.</>,
                  <>Keď je všetko v poriadku, vráťte sa a kliknite na <Kbd>{ctx.t('version:publishChanges')}</Kbd>.</>
                ]}
              />
              <Heading level={3}>Návrat k staršej verzii</Heading>
              <p>
                Karta <strong>{ctx.t('version:versions')}</strong> ukazuje každú uloženú verziu s dátumom a autorom. Otvorte ju
                a kliknite na <strong>{ctx.t('version:restoreThisVersion')}</strong>.
              </p>
              <Callout tone="info">
                <p>Obnovenie vytvorí novú verziu; z histórie sa nič nemaže, takže sa môžete vrátiť aj späť.</p>
              </Callout>
            </>
          )}
        </>
      )
    }
  }
}
