# @justanarthur/payload-plugin-mails

Design mails in Payload, personalise them per contact, and send them one by one. Opted-in and
transactional mail goes through Resend, one-to-one cold mail through a normal mailbox over SMTP.

What it will not do: send cold mail through Resend, send anything to somebody who opted out, send a mail
with a missing value, or send a cold mail that no person approved. The reasoning is in
[docs/design.md](docs/design.md).

## Install

```bash
bun add @justanarthur/payload-plugin-mails
```

Peers: `payload`, `@payloadcms/ui`, `@payloadcms/richtext-lexical` (^3.85), `react`, `react-dom` (^19.2).

```ts
import { mailsPlugin } from '@justanarthur/payload-plugin-mails'
import { resendTransport } from '@justanarthur/payload-plugin-mails/transports/resend'
import { smtpTransport } from '@justanarthur/payload-plugin-mails/transports/smtp'

mailsPlugin({
  secret: process.env.MAILS_SECRET ?? '', // 32+ characters; an empty one stops the app
  serverURL: 'https://cms.example.com',
  brands: {
    acme: {
      name: 'Acme',
      company: 'Acme Ltd',
      postalAddress: '1 Example Street, 811 01 Bratislava, Slovakia',
      privacyUrl: 'https://acme.example/privacy',
      logo: { url: 'https://acme.example/logo.png', alt: 'Acme', width: 140, height: 32 },
      colors: { accent: '#2348c7' }
    }
  },
  senders: {
    news: {
      brand: 'acme',
      from: { name: 'Acme', email: 'news@acme.example' },
      transport: resendTransport({ apiKey: process.env.RESEND_API_KEY ?? '' }),
      dailyCap: 100
    },
    outreach: {
      brand: 'acme',
      from: { name: 'Robin from Acme', email: 'robin@try-acme.example' },
      transport: smtpTransport({
        host: 'smtp.gmail.com',
        port: 465,
        auth: { user: 'robin@try-acme.example', pass: process.env.OUTREACH_SMTP_PASSWORD ?? '' }
      }),
      dailyCap: 10,
      coldSpacingMinutes: 10
    }
  },
  countries: { SK: { cold: ['published'] } }
})
```

Then run `payload generate:importmap`, and create a migration if your database uses them.

### Keep the secret

`secret` signs the opt-out links and keys the suppression list. If it changes, links in mails already sent
stop working and the list no longer recognises the people on it. Back it up, and do not share it between
environments.

## The two transports

**Resend** (`resendTransport`) carries `transactional` and `marketing` mail. Resend's
[acceptable use policy](https://resend.com/legal/acceptable-use) wants an opt-in from every recipient, so a
cold mail is refused, also when you point `smtpTransport` at Resend. Set it up:

1. Verify the sending domain in Resend (SPF and DKIM).
2. Create an API key that may only send, and put it in the environment.

**SMTP** (`smtpTransport`) also carries `cold` mail, from a normal mailbox. Use a separate domain, so that
complaints do not hurt your main one. For Google Workspace:

1. Create the mailbox on the separate domain, and set up SPF, DKIM and DMARC for it.
2. Turn on 2-step verification and create an app password, or use OAuth2:
   `auth: { type: 'OAuth2', user, clientId, clientSecret, refreshToken }`.
3. Use `smtp.gmail.com` with port 465, or port 587, where STARTTLS is required.

The certificate is always checked. Credentials may only be left out for a catcher on `localhost`. Hosts of
bulk-mail services (SES, Mailgun, SendGrid, Brevo and others) do not carry cold mail.

An image with a `data:` address in the HTML given to `smtpTransport` is sent as an inline attachment, because mail
programs do not show `data:` images.

To write your own transport, return `{ name, kinds, mailbox, send }` (type `MailTransport`).
`mailbox` names the account it sends from, e.g. server and user, and is required when `kinds` has `cold`;
`null` says that there is none, for a mail catcher on your machine. Throw
`RecipientRejectedError` when the address does not exist, and the contact is marked as bounced. For the option
`inlineImages` it also has to set `inlineImages: true` and attach the `inlineImages` of a mail, each with its
`contentId`.

## Using it

1. **Mails**: design the mail. The preview beside the form follows what you type. It fills the variables that each
   contact or message brings with samples, and lists them; or pick one of the mail's newest messages under **Filled with**
   to see the mail as its contact gets it; an approved one as it was approved. Picking one changes nothing.
2. **Contacts**: say where you found the person and on which basis you may write.
3. **Messages**: pick a contact, a mail and a sender, add the values and findings, and save. Below the form
   you see the result for this contact and whatever blocks it. Send a test to yourself, then **Approve**,
   then **Send now**.
4. After an answer, press **Mark as replied**. A waiting follow-up is cancelled.

### Variables

| | |
|---|---|
| `{{contact.name}}` | also `email`, `company`, `site`, `country`, `language`, `source` |
| `{{contact.fields.greeting}}` | a custom field of the contact |
| `{{values.score}}` | a value of this message |
| `{{findings.count}}` | how many findings this message has |
| `{{sender.name}}`, `{{sender.email}}`, `{{brand.name}}`, `{{brand.company}}` | from the config |

They work in texts, subjects and links. A missing value, an unknown name or a text that is empty in the
contact's language blocks the mail, and the error names the place.

### The hero

A picture that fills the top of the card, and under it a bar with a score. It has to be the first block.

| field | |
|---|---|
| `media` or `url` | the picture; the URL takes variables, e.g. `https://acme.example/shots/{{contact.fields.shot}}.jpg` |
| `alt` | shown while the picture is blocked |
| `link` | where the picture leads; may be empty. The text version leaves it out, so add a button too |
| `hasScore` | on by default. Without it there is only the picture |
| `label`, `score`, `of` | e.g. `Score on acme.example`, `{{values.score}}`, `of 100` |
| `site`, `note` | may be empty; e.g. `{{contact.site}}`, `Room to grow: {{values.room}} points` |
| `max` | 100; the score that fills the strip under it. The score then has to be a number. Empty for no strip |

A mail with a score is blocked for a contact without one. Make a second mail for those, with `hasScore` off. The bar
has the colors of the button, unless the brand sets `bar`, `barText`, `barMuted`, `barAccent` and `barTrack`.

### Findings

What was observed may have links, written as `[words](https://example.com)`. A finding of a message needs a source,
because it claims something about its contact. When the text has the link already, or the claim needs none, tick
**No source of its own** (`withoutSource`).

### Images in the mail

By default a mail links to its images, and many mail programs show them only after a click. With `inlineImages: true`
they travel in the mail, the logo included.

- The approval keeps a fingerprint of each image as the panel showed it. Before the send the images are fetched
  again. When one is another one, or does not load, the message fails with the reason and needs a new approval. So
  keep them where they are until the mail is sent.
- An approval through the API has to name what was seen: `{ hash, images: { [url]: hash } }`, with the `hash` that
  `POST /api/mails/images` gives for each `url`.
- All images of a mail may have 7 MB together.
- A mail that was approved before you changed the option goes out as it was approved.

### Names of websites

Gmail and Apple Mail turn `studio.example` into a blue link. The plugin makes such a name a link itself, in the color
of its text: names with a common ending, and those the mail knows from the contact's site, the brand's website or
another link. A name with accents is a link only when the mail knows the site without them: with the contact's site
`cajovna.example`, "Čajovňa.example" leads there. Otherwise nothing is guessed; write the link yourself. Dates, phone numbers and addresses are left alone
by Apple Mail; Gmail has no such switch.

### Languages

By default the texts of a mail are localized like the rest of the site, and each contact gets the mail in
their language. When the site has fewer languages than your mails, or no `localization`, set
`languages: ['en', 'sk']`. Each mail then names its one language, and is refused for a contact of another.
Switching between the two later changes the database schema and needs a migration of the texts. Databases that
check no schema, such as MongoDB, do not stop you when you forget it.

A code needs its own `labels` unless it is built in as it is: `en-US` does not use the texts of `en`. A mail is
also refused when the language of its contact changed after the approval.

### A privacy page per language

`privacyUrl` of a brand is one address, or one for each language of the mails:
`privacyUrl: { en: 'https://acme.example/privacy', sk: 'https://acme.example/sk/privacy' }`. A language without
one stops the app.

### Your own opt-out page

The opt-out page is served under Payload's API route. An app that closes that route, or has a page layout to
keep, can show the page itself:

```ts
optOut: {
  page: ({ language, token }) => `/${language}/unsubscribe?token=${token}`,
  oneClick: ({ token }) => `/api/unsubscribe?token=${token}`
}
```

```ts
import { checkOptOut, optOut } from '@justanarthur/payload-plugin-mails/opt-out'

checkOptOut(payload, token) // 'valid', 'test' or 'invalid'; changes nothing
await optOut(payload, token) // the same answer, and takes the contact off
```

- `checkOptOut` reads only the config, so `{ config: await config }` is enough and needs no database.
- The page must only ask. Mail scanners open each link, so call `optOut` on a POST, never on a GET.
- `oneClick` gets the POST of a mail program's own button (`List-Unsubscribe=One-Click`), without cookies.
  Answer it with 200, not with a redirect.
- Keep both `no-store` and `noindex`, and keep the token out of your analytics.
- The plugin's page stays available, so that links in mails sent before still work.

### Rules

| kind | basis it needs |
|---|---|
| Transactional | opted in, or customer |
| Marketing | opted in |
| Cold | one that `countries` lists for the contact's country: `optedIn`, `customer`, `published` or `referred` |

`referred` is for a contact that somebody who knows them recommended; the source has to name who.

- Cold mail to DE, AT and CZ is blocked by default, as is any country without a rule and any contact
  without a country. The rules are yours to set; this package is not legal advice.
- An address that got a cold mail gets no other one for `coldPauseDays` (90), except the one follow-up.
- `dailyCap` counts each attempt in the last 24 hours. `coldSpacingMinutes` is the least time between two
  cold mails of a sender. Both are counted per sender, so a mailbox has one sender with one `from`; it can write
  for several brands with a list, `brand: ['acme', 'other']`. Two senders on one SMTP server and user, or two
  with cold mail from one address, are refused at start. The same mailbox under a server name of its own, such
  as a relay, is not recognised.
- Marketing and cold mails always carry the company, its address, an opt-out link and the
  `List-Unsubscribe` headers.
- Deleting a contact deletes its messages. The log and, after an opt-out, a keyed hash of the address stay.
- A suppression can be lifted by deleting its row, for example when somebody opts in again.

### Copies

`cc` on a message sends a copy to people the contact sees, e.g. who recommended them: `cc: [{ email: 'robin@partner.example' }]`,
at most five, each once and none the contact's own. `bcc` on a sender sends each of its mails to addresses nobody sees, e.g. your own when the mailbox keeps
no sent mail: `bcc: ['me@acme.example']`.

- The review shows both, and the approval covers both: a changed `cc` needs a new approval, and a changed `bcc` in the
  config stops the mails approved before.
- A copy needs no basis, since the mail is to the contact. Copy only people who agreed to it.
- An address of a copy on the suppression list stops the mail; it is never left out in silence.
- The opt-out link is the contact's, and a mail with a copy says so. A mail with a copy, blind or not, has no
  `List-Unsubscribe` headers, because the mail program of a copy would show a button that takes the contact off. A
  copy who opens the link is asked first. Gmail and Yahoo want these headers from bulk senders, so leave copies out of
  marketing mail to many people. `bcc` is on the sender, so give a sender of such mail no `bcc`, and use another sender
  for the mails you want a copy of.
- A test goes to you only. The follow-up keeps the copies. Caps and spacing count the mail once.
- When the server refuses the contact but takes a copy, the mail failed, and the reason says that the copies went out.
  The contact is marked as bounced only when its mailbox or domain does not exist. A refused copy alone is kept in the
  send log.
- A transport of your own has to set `copies: true` and send `cc` and `bcc`; otherwise a mail with copies is stopped.

### Follow-up

Pick a follow-up mail on the message. When the first mail was sent, a draft is made that is due after
`afterWorkingDays` (5, public holidays not considered). It needs its own approval, goes into the same thread
over SMTP, and is cancelled by a reply mark or an opt-out.

### Sending on a schedule

By default a person presses **Send now**. With `schedule`, approved messages go out by themselves as the cap
and the spacing allow, at most one cold mail per sender and run:

```ts
schedule: { cron: '*/10 * * * *', queue: 'mails' }
```

The host has to run the queue: `jobs.autoRun` on a server that stays up, or a cron that calls Payload's
`/api/payload-jobs/run` on serverless.

### Company number and other details

`postalAddress` takes any text, so add them there: `'1 Example Street, 811 01 Bratislava, company no. 12 345 678'`.

## Options

| option | default | |
|---|---|---|
| `secret` | required | see above |
| `serverURL` | the config's `serverURL` | public `https` origin for links |
| `brands`, `senders` | required | see the example |
| `countries` | DE, AT, CZ blocked | merged over the default |
| `coldPauseDays` | `90` | |
| `languages` | the config's `localization` | see [Languages](#languages) |
| `labels` | en, sk, cs, de, uk | the opt-out and source texts of other languages |
| `mediaCollection` | | lets image blocks pick a file; it must be publicly readable |
| `inlineImages` | `false` | see [Images in the mail](#images-in-the-mail) |
| `optOut` | the plugin's page | see [Your own opt-out page](#your-own-opt-out-page) |
| `testRecipients` | | addresses a test may go to, besides the user's own; never a contact or a suppressed address |
| `access` | users who can open the admin | `read`, `edit` and `send`, each `({ req }) => boolean` |
| `schedule` | | see above |

`access.send` covers approving, sending, cancelling, reopening and lifting a suppression. Give it to fewer
people than `access.edit` if somebody other than the writer should approve.

## Good to know

- **A message stuck in "Sending"**: the app stopped during the send, so the mail may have gone out. Nothing
  sends it again. Check the mailbox, then cancel the message (possible after 15 minutes).
- **A failed message** can still have been delivered, for example after a timeout. Check before you reopen it.
- **A bounced contact** can be made active again once its address is corrected.
- **Bounces that come back later** as a mail, and answers, are not read. Mark them by hand.
- **Images** have to be PNG, JPEG or GIF, at most 3 MB, and open to everybody. For the preview and before an
  approval the server fetches each one without being signed in, as the recipient's mail program will, and the
  panel shows those bytes. An image blocks the approval, with the reason, when it needs a sign-in, does not load
  within 10 seconds, or sits at a private address or on a port other than 80 and 443. Only `serverURL` itself may
  be at such a place. A mail can have 20 images, the logo included, and an
  approval waits 30 seconds at most for all of them together.
- The panel shows images as `data:`. A Content-Security-Policy for the admin has to allow `img-src data:`.

## Later

Open and click tracking, A/B tests, visual drag and drop, reply syncing, bounce webhooks, bulk sends to
opted-in lists, an API for mails triggered by code, marketing to customers without opt-in.

## License

MIT
