import type { Labels } from './types'

export const BUILT_IN_LABELS: Record<string, Labels> = {
  en: {
    optOutHint: 'Prefer not to hear from us?',
    optOutForContact: 'The link is for the recipient, not for those in copy.',
    optOut: 'Unsubscribe',
    privacy: 'Privacy',
    source: 'Source',
    optOutTitle: 'Unsubscribe',
    optOutQuestion: 'We will not write to this address again.',
    optOutButton: 'Unsubscribe',
    optOutDone: 'Done. We will not write to you again.',
    optOutInvalid: 'This link is not valid. Please reply to the mail and we will take you off the list.',
    optOutTest: 'This is the link of a test mail. It changes nothing.'
  },
  sk: {
    optOutHint: 'Neželáte si od nás ďalšie správy?',
    optOutForContact: 'Odkaz je pre adresáta, nie pre tých, ktorí sú v kópii.',
    optOut: 'Odhlásiť sa',
    privacy: 'Ochrana súkromia',
    source: 'Zdroj',
    optOutTitle: 'Odhlásenie',
    optOutQuestion: 'Na túto adresu už nebudeme písať.',
    optOutButton: 'Odhlásiť sa',
    optOutDone: 'Hotovo. Už vám nebudeme písať.',
    optOutInvalid: 'Tento odkaz nie je platný. Odpovedzte prosím na e-mail a zo zoznamu vás odstránime.',
    optOutTest: 'Toto je odkaz z testovacieho e-mailu. Nič nemení.'
  },
  cs: {
    optOutHint: 'Nepřejete si od nás další zprávy?',
    optOutForContact: 'Odkaz je pro adresáta, ne pro ty, kdo jsou v kopii.',
    optOut: 'Odhlásit se',
    privacy: 'Ochrana soukromí',
    source: 'Zdroj',
    optOutTitle: 'Odhlášení',
    optOutQuestion: 'Na tuto adresu už nebudeme psát.',
    optOutButton: 'Odhlásit se',
    optOutDone: 'Hotovo. Už vám nebudeme psát.',
    optOutInvalid: 'Tento odkaz není platný. Odpovězte prosím na e-mail a ze seznamu vás odstraníme.',
    optOutTest: 'Toto je odkaz z testovacího e-mailu. Nic nemění.'
  },
  de: {
    optOutHint: 'Sie möchten nichts mehr von uns hören?',
    optOutForContact: 'Der Link gilt für den Empfänger, nicht für die Personen in Kopie.',
    optOut: 'Abmelden',
    privacy: 'Datenschutz',
    source: 'Quelle',
    optOutTitle: 'Abmelden',
    optOutQuestion: 'Wir schreiben nicht mehr an diese Adresse.',
    optOutButton: 'Abmelden',
    optOutDone: 'Erledigt. Wir schreiben Ihnen nicht mehr.',
    optOutInvalid: 'Dieser Link ist ungültig. Bitte antworten Sie auf die E-Mail, dann nehmen wir Sie von der Liste.',
    optOutTest: 'Das ist der Link einer Test-Mail. Er ändert nichts.'
  },
  uk: {
    optOutHint: 'Не хочете більше отримувати наші листи?',
    optOutForContact: 'Посилання для адресата, а не для тих, хто в копії.',
    optOut: 'Відписатися',
    privacy: 'Конфіденційність',
    source: 'Джерело',
    optOutTitle: 'Відписка',
    optOutQuestion: 'Ми більше не писатимемо на цю адресу.',
    optOutButton: 'Відписатися',
    optOutDone: 'Готово. Ми більше вам не писатимемо.',
    optOutInvalid: 'Це посилання недійсне. Відповідайте на лист, і ми приберемо вас зі списку.',
    optOutTest: 'Це посилання з тестового листа. Воно нічого не змінює.'
  }
}
