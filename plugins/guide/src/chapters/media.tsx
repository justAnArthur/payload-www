import type { BuiltInChapter } from './resolve'
import { shot } from './figure'

export const media: BuiltInChapter = {
  id: 'media',
  title: { en: 'Images and files', sk: 'Obrázky a súbory' },
  appliesTo: (site) => site.collections.some(({ upload }) => upload),
  content: {
    en: (ctx) => {
      const { Callout, Heading, Steps } = ctx.ui
      const library = ctx.site.collections.find(({ upload }) => upload)
      return (
        <>
          <p>
            Images and documents live in the media library{library ? <> (<strong>{library.label}</strong> in the menu)</> : null}.
            Upload a file once and use it on as many pages as you like.
          </p>
          {shot(ctx, 'media', 'The media library: every uploaded image and file in one place.')}
          <Heading level={3}>Upload an image</Heading>
          <Steps
            steps={[
              <>In an image field click <strong>{ctx.t('fields:uploadNewLabel', { label: '' }).trim()}</strong>, or drag the file onto the field.</>,
              <>Fill in the <strong>alt text</strong>: one sentence saying what the picture shows.</>,
              <>Save. To reuse a picture that is already uploaded, choose it from the library instead.</>
            ]}
          />
          <Callout tone="tip" title="Good alt text">
            <p>“Two technicians checking a forklift in the warehouse” helps blind visitors and search engines. “Image1.jpg” helps nobody.</p>
          </Callout>
          <Heading level={3}>Sizes and cropping</Heading>
          <p>
            Upload the largest good-quality JPG, PNG or WebP you have (up to a few megabytes); the website makes smaller
            versions for phones by itself. If the important part of a photo gets cut off, set
            the <strong>{ctx.t('upload:focalPoint')}</strong> on the image so cropping keeps it in view.
          </p>
          <Callout tone="warning" title="Deleting a file removes it everywhere">
            <p>A file used on several pages disappears from all of them. To change a picture, replace the file in the existing entry instead.</p>
          </Callout>
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading, Steps } = ctx.ui
      const library = ctx.site.collections.find(({ upload }) => upload)
      return (
        <>
          <p>
            Obrázky a dokumenty sú v knižnici médií{library ? <> (v menu <strong>{library.label}</strong>)</> : null}. Súbor nahráte
            raz a môžete ho použiť na ľubovoľnom počte stránok.
          </p>
          {shot(ctx, 'media', 'Knižnica médií: všetky nahraté obrázky a súbory na jednom mieste.')}
          <Heading level={3}>Nahratie obrázka</Heading>
          <Steps
            steps={[
              <>V poli pre obrázok kliknite na <strong>{ctx.t('fields:uploadNewLabel', { label: '' }).trim()}</strong> alebo súbor do poľa pretiahnite.</>,
              <>Vyplňte <strong>alternatívny text</strong>: jednu vetu o tom, čo je na obrázku.</>,
              <>Uložte. Ak je obrázok už nahratý, vyberte ho radšej z knižnice.</>
            ]}
          />
          <Callout tone="tip" title="Dobrý alternatívny text">
            <p>„Dvaja technici kontrolujú vysokozdvižný vozík v sklade“ pomôže nevidiacim aj vyhľadávačom. „Obrazok1.jpg“ nepomôže nikomu.</p>
          </Callout>
          <Heading level={3}>Veľkosti a orez</Heading>
          <p>
            Nahrajte najväčší kvalitný JPG, PNG alebo WebP, aký máte (do niekoľkých megabajtov); menšie verzie pre mobily si
            web vytvorí sám. Ak sa dôležitá časť fotky oreže, nastavte na obrázku <strong>{ctx.t('upload:focalPoint')}</strong>,
            aby ju orez zachoval.
          </p>
          <Callout tone="warning" title="Zmazaný súbor zmizne všade">
            <p>Súbor použitý na viacerých stránkach zmizne zo všetkých. Ak chcete obrázok zmeniť, nahraďte súbor v existujúcej položke.</p>
          </Callout>
        </>
      )
    }
  }
}
