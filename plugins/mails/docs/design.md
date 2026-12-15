# Design

`@justanarthur/payload-plugin-mails` designs mails in Payload, personalises them per contact, and
sends them one at a time through the transport their kind is allowed on.

## Data

| collection | holds | who writes |
|---|---|---|
| `mails` | the design: kind, brand, subject, preheader, blocks (texts localized) | editors |
| `mail-contacts` | person, where found, basis, status, custom fields | editors |
| `mail-messages` | one mail for one contact: per-send values, findings, follow-up, approval, the frozen result | editors fill the draft; every state change goes through an endpoint |
| `mail-log` | one row per attempt, written before the transport is called | the plugin only |
| `mail-suppressions` | keyed hash of each opted-out or bounced address | the plugin only |
| `mail-locks` | one row per sender while it sends | the plugin only |

Brands and senders are plugin config, because a sender carries credentials and a brand carries the
legal identity that each mail must show.

## Kinds, bases and transports

| kind | needs the basis | Resend | SMTP mailbox |
|---|---|---|---|
| `transactional` | `optedIn` or `customer` | yes | yes |
| `marketing` | `optedIn` | yes | yes |
| `cold` | one listed for the contact's country | **refused** | yes |

A transport declares the kinds it carries. There is no option to widen that, and the SMTP transport
drops `cold` when its host is a bulk-mail relay, so Resend's SMTP endpoint is not a way round its
policy. A published address cannot get a "transactional" mail, so relabelling does not work either.

Country rules are `{ SK: { cold: ['published'] } }`. No rule, or no country, means no cold mail.
DE, AT and CZ ship as blocked.

## States of a message

```
draft --approve--> approved --send--> sending --> sent --reply mark--> (repliedAt)
  ^                   |                  |
  '----- reopen ------+----- failed <----'        draft/approved --opt-out, reply--> cancelled
```

- **Approve** renders the mail strictly and stores the exact subject, HTML and text. The approver sends
  back the hash of what they were shown; if the result changed since, approval is refused. Later edits
  to the mail do not change an approved message.
- **Send** holds the sender's lock, reloads everything, and checks again: contact status, suppression
  list, basis, country, address unchanged, daily cap, spacing, follow-up parent. Then it writes the log
  row and calls the transport.
- A crash after the transport call leaves the message in `sending`. It is never retried by itself.

The lock is an insert on a unique column, the one operation that is atomic on every Payload database.
The cap is a rolling 24 hours, so it needs no time zone and cannot be doubled around midnight.

## Personalisation

`{{contact.name}}`, `{{contact.fields.x}}`, `{{values.x}}`, `{{findings.count}}`, `{{sender.name}}`,
`{{brand.name}}`. One pass, no expressions. A missing value, an unknown name, broken braces, a
`{single}` brace placeholder, a text missing in the contact's language, or a value that itself contains
braces is a *problem*. Problems are collected with the place they occur, and any problem blocks the
approval and the test send. Only the design preview shows a mail that has problems.

## Opt-out

The layout, not an editor, adds the company, the postal address and the opt-out link to each marketing
and cold mail, and the result is checked for all three before approval. The link carries
`[contact id, address hash]` and an HMAC. Opening it only shows a button, since mail scanners follow
links; the POST opts out, and the same URL serves `List-Unsubscribe-Post`. The address hash goes on the
suppression list, which outlives the contact record, so deleting and re-importing somebody does not
make them mailable.

## Rendering

React elements to HTML and text with `@react-email/render`. `@react-email/components` is deprecated on
npm, and its successor `react-email` 6 installs a dev server, esbuild and Tailwind, so the few
table-based elements needed are in `src/render/primitives.tsx`.

## Not in this version

Open and click tracking, A/B tests, visual drag and drop, reply syncing, bounce webhooks, bulk sends to
opted-in lists, an API for mails triggered by code, marketing to customers without opt-in.
