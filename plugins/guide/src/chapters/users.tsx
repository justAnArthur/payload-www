import type { BuiltInChapter } from './resolve'

export const users: BuiltInChapter = {
  id: 'users',
  title: { en: 'Users and passwords', sk: 'Používatelia a heslá' },
  content: {
    en: (ctx) => {
      const { Callout, Heading, Steps } = ctx.ui
      const usersEntity = ctx.site.collections.find(({ slug }) => slug === ctx.site.userCollection)
      return (
        <>
          <p>Everyone who edits the website has their own account. Don't share yours: the history shows who changed what.</p>
          <Heading level={3}>Adding a colleague</Heading>
          <Steps
            steps={[
              <>Open <strong>{usersEntity?.label ?? 'Users'}</strong> in the menu and click <strong>{ctx.t('general:createNew')}</strong>.</>,
              <>Enter their e-mail and a temporary password, and save.</>,
              <>Send them the address of the admin and ask them to change the password when they first sign in.</>
            ]}
          />
          <Heading level={3}>Changing your password</Heading>
          <p>
            Click your avatar at the bottom of the menu to open <strong>{ctx.t('authentication:account')}</strong>, then
            click <strong>{ctx.t('authentication:changePassword')}</strong>. Forgot it? Use{' '}
            <strong>{ctx.t('authentication:forgotPassword')}</strong> on the sign-in page and follow the e-mail.
          </p>
          <Callout tone="warning" title="Signing out">
            <p>On a shared computer, always sign out: your avatar → <strong>{ctx.t('authentication:logout')}</strong>.</p>
          </Callout>
        </>
      )
    },
    sk: (ctx) => {
      const { Callout, Heading, Steps } = ctx.ui
      const usersEntity = ctx.site.collections.find(({ slug }) => slug === ctx.site.userCollection)
      return (
        <>
          <p>Každý, kto upravuje web, má vlastný účet. Svoj s nikým nezdieľajte: história ukazuje, kto čo zmenil.</p>
          <Heading level={3}>Pridanie kolegu</Heading>
          <Steps
            steps={[
              <>V menu otvorte <strong>{usersEntity?.label ?? 'Users'}</strong> a kliknite na <strong>{ctx.t('general:createNew')}</strong>.</>,
              <>Zadajte jeho e-mail a dočasné heslo a uložte.</>,
              <>Pošlite mu adresu administrácie a poproste ho, aby si pri prvom prihlásení zmenil heslo.</>
            ]}
          />
          <Heading level={3}>Zmena hesla</Heading>
          <p>
            Kliknite na svoj avatar dole v menu, otvorí sa <strong>{ctx.t('authentication:account')}</strong>, a tam kliknite
            na <strong>{ctx.t('authentication:changePassword')}</strong>. Zabudli ste ho? Na prihlasovacej stránke použite{' '}
            <strong>{ctx.t('authentication:forgotPassword')}</strong> a postupujte podľa e-mailu.
          </p>
          <Callout tone="warning" title="Odhlásenie">
            <p>Na zdieľanom počítači sa vždy odhláste: avatar → <strong>{ctx.t('authentication:logout')}</strong>.</p>
          </Callout>
        </>
      )
    }
  }
}
