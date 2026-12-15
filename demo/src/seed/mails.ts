import type { Payload } from 'payload'

type LexicalNode = { type: string; version: number; [key: string]: unknown }

const paragraph = (...children: LexicalNode[]): LexicalNode => ({
  type: 'paragraph', format: '', indent: 0, version: 1, direction: null, textFormat: 0, children
})
const words = (text: string, format = 0): LexicalNode => ({ type: 'text', text, format, detail: 0, mode: 'normal', style: '', version: 1 })
const richText = (...children: LexicalNode[]) => ({
  root: { type: 'root', format: '' as const, indent: 0, version: 1, direction: null, children }
})

const CONTACT_EMAIL = 'jana@studio.example'

/** One cold mail with every block type, a contact, and a draft for that contact, ready to review. */
export const ensureMails = async (payload: Payload) => {
  const { totalDocs } = await payload.count({ collection: 'mail-contacts', where: { email: { equals: CONTACT_EMAIL } } })
  if (totalDocs > 0) return

  const mail = await payload.create({
    collection: 'mails',
    locale: 'en',
    data: {
      name: 'Website check',
      kind: 'cold',
      brand: 'kestrel',
      subject: '{{findings.count}} things I noticed on {{contact.site}}',
      preheader: 'Each one with what was read and its source.',
      blocks: [
        { blockType: 'mailHeading', eyebrow: 'A check of {{contact.site}}', text: 'Your site, read once from start to end.', level: 'h1' },
        {
          blockType: 'mailText',
          content: richText(
            paragraph(words('Hi {{contact.name}},')),
            paragraph(words('I read '), words('{{contact.company}}', 1), words('’s site on {{values.date}}. This is what stood out.'))
          )
        },
        {
          blockType: 'mailStats',
          items: [
            { label: 'Checks met', note: 'Of those measured', value: '{{values.met}}', unit: 'of {{values.measured}}' },
            { label: 'Must-haves', note: 'Not met', value: '{{values.missing}}', unit: 'to look at' }
          ]
        },
        { blockType: 'mailHeading', text: 'Worth a look first', level: 'h2' },
        { blockType: 'mailFindings', from: 'message' },
        { blockType: 'mailButton', label: 'See the full result', url: '{{values.result}}' },
        {
          blockType: 'mailColumns',
          columns: [
            { blocks: [{ blockType: 'mailText', content: richText(paragraph(words('No signup', 1)), paragraph(words('The result is open to you as it is.'))) }] },
            { blocks: [{ blockType: 'mailText', content: richText(paragraph(words('Wrong somewhere?', 1)), paragraph(words('Reply and tell me, I read each answer.'))) }] }
          ]
        },
        { blockType: 'mailText', content: richText(paragraph(words('{{sender.name}}'))) },
        { blockType: 'mailFooter', content: richText(paragraph(words('I found your contact at {{contact.source}}.'))) }
      ]
    }
  })

  const contact = await payload.create({
    collection: 'mail-contacts',
    data: {
      name: 'Jana', email: CONTACT_EMAIL, company: 'Studio Example', site: 'studio.example', country: 'SK', language: 'en',
      basis: 'published', source: 'https://studio.example/contact', status: 'active'
    }
  })

  await payload.create({
    collection: 'mail-messages',
    data: {
      mail: mail.id,
      contact: contact.id,
      sender: 'outreach',
      values: [
        { key: 'date', value: '15 December 2026' }, { key: 'met', value: '31' }, { key: 'measured', value: '40' },
        { key: 'missing', value: '2' }, { key: 'result', value: 'https://example.com/result/1' }
      ],
      findings: [
        { title: 'The contact form has no labels', observed: 'Three fields show their name only as a placeholder.', sourceName: 'WCAG 2.2, 3.3.2', sourceUrl: 'https://www.w3.org/TR/WCAG22/#labels-or-instructions' },
        { title: 'The page has no description', observed: 'Search results show a random sentence instead.', sourceName: 'example.com', sourceUrl: 'https://example.com/descriptions' }
      ]
    }
  })
}
