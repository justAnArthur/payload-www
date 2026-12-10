import type { BuiltInChapter } from './resolve'

export const forms: BuiltInChapter = {
  id: 'forms',
  title: { en: 'Forms and inquiries', sk: 'Formuláre a dopyty' },
  appliesTo: (site) => site.forms || site.formSubmissions,
  content: {
    en: (ctx) => {
      const { Callout, Heading, Steps } = ctx.ui
      const label = (slug: string, fallback: string) => ctx.site.collections.find((entity) => entity.slug === slug)?.label ?? fallback
      return (
        <>
          <p>
            Contact and order forms on the website send what visitors fill in to the admin. Each sent form is
            an <strong>inquiry</strong> (a submission) you can read there{ctx.site.forms ? `, and the forms themselves are edited in ${label('forms', 'Forms')}` : ''}.
          </p>
          <Heading level={3}>Reading inquiries</Heading>
          <Steps
            steps={[
              <>Open <strong>{label('form-submissions', 'Form submissions')}</strong> in the menu. The newest inquiries are at the top.</>,
              <>Click one to see everything the visitor filled in and which form they used.</>,
              <>Reply from your own e-mail; the admin does not send replies.</>
            ]}
          />
          {ctx.site.forms && (
            <>
              <Heading level={3}>Editing a form</Heading>
              <p>
                In <strong>{label('forms', 'Forms')}</strong> you change a form's fields, the message shown after sending, and who gets an
                e-mail about each new inquiry.
              </p>
            </>
          )}
          <Callout tone="warning" title="Personal data">
            <p>Inquiries contain visitors' personal data. Don't forward them outside the company, and delete the ones you no longer need.</p>
          </Callout>
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading, Steps } = ctx.ui
      const label = (slug: string, fallback: string) => ctx.site.collections.find((entity) => entity.slug === slug)?.label ?? fallback
      return (
        <>
          <p>
            Kontaktné a objednávkové formuláre na webe posielajú, čo návštevník vyplní, do administrácie. Každý odoslaný
            formulár je <strong>dopyt</strong>, ktorý si tam prečítate{ctx.site.forms ? `; samotné formuláre sa upravujú v kolekcii ${label('forms', 'Forms')}` : ''}.
          </p>
          <Heading level={3}>Čítanie dopytov</Heading>
          <Steps
            steps={[
              <>V menu otvorte <strong>{label('form-submissions', 'Form submissions')}</strong>. Najnovšie dopyty sú hore.</>,
              <>Kliknutím na dopyt uvidíte všetko, čo návštevník vyplnil, aj to, ktorý formulár použil.</>,
              <>Odpovedzte zo svojho e-mailu; administrácia odpovede neposiela.</>
            ]}
          />
          {ctx.site.forms && (
            <>
              <Heading level={3}>Úprava formulára</Heading>
              <p>
                V kolekcii <strong>{label('forms', 'Forms')}</strong> zmeníte polia formulára, správu zobrazenú po odoslaní aj to, komu príde e-mail
                o každom novom dopyte.
              </p>
            </>
          )}
          <Callout tone="warning" title="Osobné údaje">
            <p>Dopyty obsahujú osobné údaje návštevníkov. Neposielajte ich mimo firmy a tie, ktoré už nepotrebujete, zmažte.</p>
          </Callout>
        </>
      )
    }
  }
}
