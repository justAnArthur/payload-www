# Design

`@justanarthur/payload-plugin-mails` designs mails in Payload, personalises them per contact, and
sends them one at a time through the transport their kind is allowed on.

## Data

| collection | holds | who writes |
|---|---|---|
| `mails` | the design: kind, brand, subject, preheader, blocks (texts localized, or one `language` per mail with the option `languages`) | editors |
| `mail-contacts` | person, where found, basis, status, custom fields | editors |
| `mail-messages` | one mail for one contact: per-send values, findings, follow-up, approval, the frozen result | editors fill the draft; every state change goes through an endpoint |
| `mail-log` | one row per attempt, written before the transport is called | the plugin only |
| `mail-suppressions` | keyed hash of each opted-out or bounced address | the plugin only |
| `mail-locks` | one row per sender and contact while a mail goes out | the plugin only |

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
  back the hash of what they were shown, sender included; if it changed since, approval is refused. Later edits
  to the mail do not change an approved message.
- **Send** holds the lock of the sender and of the contact, reloads everything, and checks again: contact
  status, suppression list, basis, country, address and sender unchanged, daily cap, spacing, follow-up
  parent. Then it writes the log row and calls the transport. One approval is good for one attempt.
- A crash after the transport call leaves the message in `sending`. It is never retried by itself.

State fields are written straight to the database, field by field. Payload's own update writes the whole
document as it was read, so an edit that overlaps a send would otherwise set `sent` back to `approved`;
the collection's hook drops these fields from every ordinary write, duplicates included.

A mailbox has one sender, because cap and spacing are the sender's. A transport that carries cold mail has to name
its mailbox, and two senders on one mailbox stop the app. `null` is for a mail catcher on this machine.

The lock is an insert on a unique column, the one operation that is atomic on every Payload database.
The cap is a rolling 24 hours, so it needs no time zone and cannot be doubled around midnight.

## Personalisation

`{{contact.name}}`, `{{contact.fields.x}}`, `{{values.x}}`, `{{findings.count}}`, `{{sender.name}}`,
`{{brand.name}}`. One pass, no expressions. A missing value, an unknown name, broken braces, a
`{single}` brace placeholder, a text missing in the contact's language, or a value that itself contains
braces is a *problem*. Problems are collected with the place they occur, and any problem blocks the
approval and the test send. Only the design preview shows a mail that has problems. The optional texts
(preheader, eyebrow, note, unit) are left out when they are empty in the contact's language.

With the option `languages` a mail names its one language and is refused for a contact of another, its follow-up
included. Either way the language is frozen at approval, and a contact whose language changed since is not mailed.

The preview of a design fills what each message brings with samples, so that it looks like a mail: a sample contact,
the name of each value, a drawn picture that nobody fetches, a score, and findings shaped like those of the mail's
latest message. Picked, a draft fills it instead, through the same `renderMessage` as its review, with the form's
texts when they are in the contact's language and the saved ones otherwise. An approved message shows what was
approved, as its review does, and says when one of its images is another one now. It is read with the access of the person
who looks, so only those who may read messages can pick one.

The preview is written into a frame with `srcdoc`. A preview page under the API route would need the host to let
it be framed and run a script, which a strict Content-Security-Policy does not.

An approval is for what was seen, images included. The browser of the approver is the wrong one to load them: it
sends its cookies, so it shows images the recipient cannot open, and a strict policy blocks other hosts. So the
server fetches each image signed out, the panel shows those bytes as `data:`, and the approval endpoint makes the
same check itself. The server connects only to public addresses, checked on the very connection, and to its own
origin, so a mail cannot be used to look into its network. The check runs before
the sender's lock is taken, so a slow image does not hold up other mails. An image can still change after the
approval, unless it travels in the mail.

With `inlineImages` the message keeps a SHA-256 of each image, not the bytes: up to 7 MB per message would not belong
in the database. The panel sends back the hashes of what it showed, the approval compares them with what it fetches,
and the send compares again. The frozen HTML keeps the addresses; only the copy that goes out points at the
attachments. A message without hashes was approved with links and is sent with links, whatever the option says now.

The stylesheet with a brand's web fonts is the one thing the browser loads itself; it comes from the
config, not from a mail.

## Copies

A copy is part of what is approved: `cc` is content of the message, and the hash covers it and the sender's `bcc`. The
hash is the one of the version before when there are no copies, so earlier approvals still count. One mail goes to
the contact and its copies, so it cannot carry an opt-out link of each; the link stays the contact's. The
`List-Unsubscribe` headers would let the mail program of a copy take the contact off without a question, so a mail
with any copy, blind ones included, has none, and the link in the text leads to the page that asks.

## Opt-out

The layout, not an editor, adds the company, the postal address and the opt-out link to each marketing
and cold mail, and the result is checked for all three before approval. The link carries
`[contact id, address hash]` and an HMAC. Opening it only shows a button, since mail scanners follow
links; the POST opts out, and the same URL serves `List-Unsubscribe-Post`. The address hash goes on the
suppression list, which outlives the contact record, so deleting and re-importing somebody does not
make them mailable. The contact is opted out too, whatever address it has by then.

A host can serve the page and the one-click address itself (option `optOut`). It gets two functions, one that only
reads a token and one that opts out; they reach the plugin's options through the config's `custom`, which Payload
keeps on the server.

## Rendering

React elements to HTML and text with `@react-email/render`. `@react-email/components` is deprecated on
npm, and its successor `react-email` 6 installs a dev server, esbuild and Tailwind, so the few
table-based elements needed are in `src/render/primitives.tsx`.

Gmail and Apple Mail link names of websites by themselves, which is unreadable on a dark bar, and they leave links
alone. So `siteNames.ts` links them first. Nobody sees such a link in the review, so it takes only whole names, from one
space to the next but for punctuation, in any alphabet and across bold or linked parts. Anything looser finds the site
of somebody else: `a.example` in "Čajovňa.example", `s.com` in "Levi's.com". An accent is dropped only when the mail
already knows the resulting site.

Outlook on Windows lays mails out with Word. What it needs is in conditional comments (`mailApps.tsx`), put in after
React, which cannot write them.

## Not in this version

Open and click tracking, A/B tests, visual drag and drop, reply syncing, bounce webhooks, bulk sends to
opted-in lists, an API for mails triggered by code, marketing to customers without opt-in.
