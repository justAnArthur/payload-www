import { guidePlugin } from '@justanarthur/payload-plugin-guide'
import { mailsPlugin } from '@justanarthur/payload-plugin-mails'
import { smtpTransport } from '@justanarthur/payload-plugin-mails/transports/smtp'
import type { Plugin } from 'payload'

import { getServerSideURL } from '../utilities/getURL'

export const plugins: Plugin[] = [
  guidePlugin({
    theme: { accent: 'oklch(0.62 0.17 155)', radius: '14px' },
    components: { Callout: '@/components/guide/Callout#Callout' },
    chapters: [
      {
        id: 'demo-blocks',
        title: { en: 'Blocks in this demo', sk: 'Bloky v tomto deme' },
        content: '@/components/guide/DemoChapter#DemoChapter',
        position: { after: 'pages' }
      }
    ]
  }),
  mailsPlugin({
    secret: process.env.MAILS_SECRET ?? '',
    serverURL: getServerSideURL(),
    mediaCollection: 'media',
    brands: {
      kestrel: {
        name: 'kestrel',
        company: 'Kestrel Demo Ltd',
        postalAddress: '1 Example Street, 811 01 Bratislava, Slovakia',
        privacyUrl: 'https://example.com/privacy',
        colors: {
          background: '#f3f5f9', border: '#d9dee8', text: '#141a26', muted: '#525d70',
          accent: '#2348c7', button: '#141a26'
        },
        fonts: { heading: "Georgia, 'Times New Roman', serif" }
      }
    },
    senders: {
      outreach: {
        brand: 'kestrel',
        from: { name: 'Robin Demo', email: 'robin@example.com' },
        // the catcher of `bun run mail-catcher`; the demo has no way to send a real mail
        transport: smtpTransport({ host: 'localhost', port: 1025 }),
        dailyCap: 10,
        coldSpacingMinutes: 5
      }
    },
    countries: { SK: { cold: ['published'] } }
  })
]
