# Changelog

All notable changes to `@justanarthur/payload-plugin-mails` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
