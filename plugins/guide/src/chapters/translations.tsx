import type { BuiltInChapter } from './resolve'
import { shot } from './figure'

const languageName = (site: { locales: { code: string; label: string }[] }, code?: string) =>
  site.locales.find((locale) => locale.code === code)?.label ?? code?.toUpperCase() ?? ''

export const translations: BuiltInChapter = {
  id: 'translations',
  title: { en: 'Automatic translations', sk: 'Automatické preklady' },
  appliesTo: (site) => site.translator.enabled,
  content: {
    en: (ctx) => {
      const { Callout, Heading, Kbd, Steps } = ctx.ui
      const source = languageName(ctx.site, ctx.site.defaultLocale)
      const others = ctx.site.locales.filter(({ code }) => code !== ctx.site.defaultLocale).map(({ label }) => label)
      return (
        <>
          <p>
            You write in one language, the <strong>source language</strong>: {source}. The website translates the text into
            the other languages ({others.join(', ')}) for you{ctx.site.translator.autoTranslate ? ' every time you publish' : ''}.
          </p>
          <Heading level={3}>Switching language</Heading>
          <p>
            The language switcher at the top of the edit screen chooses which language you are editing. Fields that are the
            same in every language, such as images, stay the same whichever you pick.
          </p>
          {shot(ctx, 'locale-switcher', 'The language switcher in the edit screen.')}
          {ctx.site.translator.autoTranslate && (
            <>
              <Heading level={3}>How the automatic translation works</Heading>
              <Steps
                steps={[
                  <>Edit the page in {source} and click <Kbd>{ctx.t('version:publishChanges')}</Kbd>.</>,
                  <>The translation runs in the background. After a minute or two, reload the page and switch language to see it.</>,
                  ctx.site.translator.mode === 'all'
                    ? 'Every field in the other languages is translated again, so a correction made there is overwritten. Fix the source text instead.'
                    : 'Empty fields in the other languages are filled in. Translations that already exist, including ones you corrected, are kept.'
                ]}
              />
            </>
          )}
          {ctx.site.translator.review && (
            <>
              <Heading level={3}>Reviewing translations</Heading>
              <p>
                <a href={`${ctx.adminRoute}/translations`}>Translations</a> in the menu shows how much of each page is translated
                into each language. Open a cell to compare the source and the translation field by field. From there
                you can <strong>Translate missing fields</strong>, <strong>Re-translate all</strong> or <strong>Mark reviewed</strong>.
              </p>
              {shot(ctx, 'translations', 'The translations overview: one row per page, one column per language.')}
            </>
          )}
          <Heading level={3}>Fixing a translation</Heading>
          <p>
            Switch to the language, correct the text and save.{' '}
            {ctx.site.translator.mode === 'all'
              ? 'The next publish in the source language translates everything again, so make lasting fixes in the source text.'
              : 'Your correction stays: the next automatic translation only fills fields that are empty.'}
          </p>
          <Callout tone="warning" title="What is not translated">
            <ul>
              <li>images, files, numbers, dates and choices from a list;</li>
              <li>links to other pages and entries (they point to the same entry in every language);</li>
              <li>fields that are shared by all languages.</li>
            </ul>
            <p>Machine translation can also get names, product terms and tone wrong. Read important pages in every language before you rely on them.</p>
          </Callout>
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading, Kbd, Steps } = ctx.ui
      const source = languageName(ctx.site, ctx.site.defaultLocale)
      const others = ctx.site.locales.filter(({ code }) => code !== ctx.site.defaultLocale).map(({ label }) => label)
      return (
        <>
          <p>
            Píšete v jednom jazyku, v <strong>zdrojovom jazyku</strong>: {source}. Do ostatných jazykov ({others.join(', ')}) web
            text preloží za vás{ctx.site.translator.autoTranslate ? ' pri každom zverejnení' : ''}.
          </p>
          <Heading level={3}>Prepínanie jazyka</Heading>
          <p>
            Prepínač jazyka v hornej časti obrazovky úprav určuje, ktorý jazyk upravujete. Polia, ktoré sú vo všetkých
            jazykoch rovnaké (napríklad obrázky), zostanú rovnaké, nech vyberiete ktorýkoľvek.
          </p>
          {shot(ctx, 'locale-switcher', 'Prepínač jazyka na obrazovke úprav.')}
          {ctx.site.translator.autoTranslate && (
            <>
              <Heading level={3}>Ako funguje automatický preklad</Heading>
              <Steps
                steps={[
                  <>Upravte stránku v jazyku {source} a kliknite na <Kbd>{ctx.t('version:publishChanges')}</Kbd>.</>,
                  <>Preklad beží na pozadí. O minútu či dve stránku obnovte a prepnite jazyk.</>,
                  ctx.site.translator.mode === 'all'
                    ? 'Všetky polia v ostatných jazykoch sa preložia znova, takže oprava urobená v nich sa prepíše. Opravte radšej zdrojový text.'
                    : 'Prázdne polia v ostatných jazykoch sa vyplnia. Existujúce preklady, aj tie, ktoré ste opravili, zostanú.'
                ]}
              />
            </>
          )}
          {ctx.site.translator.review && (
            <>
              <Heading level={3}>Kontrola prekladov</Heading>
              <p>
                <a href={`${ctx.adminRoute}/translations`}>Translations</a> v menu ukazuje, koľko z každej stránky je preložené do
                každého jazyka. Po otvorení bunky porovnáte zdroj a preklad pole po poli. Odtiaľ môžete
                spustiť <strong>Translate missing fields</strong> (preložiť chýbajúce), <strong>Re-translate all</strong> (preložiť
                všetko znova) alebo <strong>Mark reviewed</strong> (označiť ako skontrolované).
              </p>
              {shot(ctx, 'translations', 'Prehľad prekladov: riadok pre každú stránku, stĺpec pre každý jazyk.')}
            </>
          )}
          <Heading level={3}>Oprava prekladu</Heading>
          <p>
            Prepnite na daný jazyk, opravte text a uložte.{' '}
            {ctx.site.translator.mode === 'all'
              ? 'Ďalšie zverejnenie v zdrojovom jazyku preloží všetko znova, preto trvalé opravy robte v zdrojovom texte.'
              : 'Vaša oprava zostane: ďalší automatický preklad vypĺňa iba prázdne polia.'}
          </p>
          <Callout tone="warning" title="Čo sa neprekladá">
            <ul>
              <li>obrázky, súbory, čísla, dátumy a voľby zo zoznamu;</li>
              <li>odkazy na iné stránky a položky (vo všetkých jazykoch vedú na tú istú položku);</li>
              <li>polia spoločné pre všetky jazyky.</li>
            </ul>
            <p>Strojový preklad môže pokaziť aj mená, odborné výrazy a tón. Dôležité stránky si prečítajte v každom jazyku.</p>
          </Callout>
        </>
      )
    }
  }
}
