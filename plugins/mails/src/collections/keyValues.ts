import type { ArrayField } from 'payload'

import type { KeyValueRow } from '../types'
import { KEY_PATTERN } from '../variables'

/** Free fields an editor adds, read in mails as `{{<prefix>.<key>}}`. */
export const keyValues = (name: string, prefix: string, label: string): ArrayField => ({
  name,
  type: 'array',
  label,
  admin: { description: `Available in mails as {{${prefix}.key}}.`, initCollapsed: false },
  validate: (rows) => {
    const keys = ((rows ?? []) as KeyValueRow[]).map(({ key }) => key)
    const twice = keys.find((key, index) => key && keys.indexOf(key) !== index)
    return twice ? `The key "${twice}" is there twice.` : true
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'key',
          type: 'text',
          required: true,
          validate: (value: string | null | undefined) =>
            (value && KEY_PATTERN.test(value)) || 'Start with a letter; use only letters, digits and _.'
        },
        { name: 'value', type: 'textarea', required: true }
      ]
    }
  ]
})
