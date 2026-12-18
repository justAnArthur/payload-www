# Changelog

All notable changes to `@justanarthur/payload-plugin-mails` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

The database schema changes, so a database with migrations needs a new one. A language with its own `labels` needs
the new label `optOutForContact`.

### Added

- `cc` on a message: copies that the contact sees. The approval covers them, the follow-up keeps them, and a copy on
  the suppression list stops the mail. A mail with any copy has no `List-Unsubscribe` headers, and one with `cc` says
  that its opt-out link is the recipient's.
- `bcc` on a sender: blind copies of each of its mails, tests excepted. Changing it stops mails that were approved
  before.
- A transport declares `copies: true` to carry them, and may return the copies that the server refused; the send log
  keeps them. `smtpTransport` fails the mail when the server refuses the contact but takes a copy, and marks the
  contact as bounced only when its mailbox does not exist.

## [0.2.0] - 2026-12-17

The database schema changes, so a database with migrations needs a new one.

### Added

- Hero block: a picture from edge to edge at the top of the card, with an optional link and an optional score bar
  under it. The score is text, so it shows while pictures are blocked.
- `inlineImages`: images travel in the mail. The approval keeps a fingerprint of each one that was seen, and the
  mail is not sent when an image is another one by then. A transport of your own has to declare that it sends them.
- Links in what was observed in a finding, written as `[words](https://…)`.
- A finding of a message can go without a source of its own when somebody ticks that. The default stays: it needs one.
- The basis `referred` for a contact that somebody recommended. It is only for cold mail, and no country allows it
  by default.
- `smtpTransport` sends `data:` images in the HTML as inline attachments.

### Changed

- Outlook on Windows gets a mail of 560 pixels, buttons with padding, images that fit, and fonts it has.
- The preview line is not followed by the first words of the mail.
- Names of websites are links in the color of their text, so that Gmail and Apple Mail do not make blue ones. Apple
  Mail is told to leave dates, phone numbers and addresses alone.
- `[words](address)` in what was observed is now a link. With an address that is not a full link it blocks the mail.

## [0.1.0] - 2026-12-15

### Added

- `mailsPlugin`: mails made of blocks with a live preview, contacts with a basis and a status, and one
  message per contact that is reviewed, approved and sent.
- `resendTransport` for opted-in and transactional mail, `smtpTransport` for these and one-to-one cold mail.
- Variables that block the mail when they have no value.
- `languages`: mail languages apart from the site's; each mail then goes only to contacts of its language.
- `optOut` and the entry `/opt-out`: the opt-out page and its one-click address can be the host's own.
- One sender may write for several brands. A transport that carries cold mail names its `mailbox`, and each
  mailbox has one sender, so that it has one cap.
- `privacyUrl` of a brand can differ per language.
- Images are fetched by the server as the recipient gets them, for the preview and before each approval. One that
  needs a sign-in, does not load or is not public blocks the approval.
- Country rules, a daily cap, spacing between cold mails, one follow-up, a send log, signed opt-out links
  and a suppression list that outlives the contact.
