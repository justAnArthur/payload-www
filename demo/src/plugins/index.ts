import { guidePlugin } from '@justanarthur/payload-plugin-guide'
import type { Plugin } from 'payload'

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
  })
]
