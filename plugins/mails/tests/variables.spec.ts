import { describe, expect, it } from 'vitest'

import { createInterpolator, type Scope } from '../src/variables'
import { brand } from './app'

const scope: Scope = {
  contact: { name: ' Jana ', site: 'studio.example', company: '', fields: [{ key: 'greeting', value: 'Dobrý deň' }] },
  values: [
    { key: 'url', value: 'https://norma.example/r/1?x=a b' },
    { key: 'script', value: 'javascript:alert(1)' },
    { key: 'nested', value: 'see {{contact.name}}' },
    { key: 'single', value: 'Hi {firstname}' }
  ],
  findingsCount: 3,
  sender: { name: 'Arthur', email: 'a@acme.example' },
  brand
}

const run = (method: 'text' | 'optional' | 'url', template?: string) => {
  const interpolate = createInterpolator(scope)
  return { result: interpolate[method](template, 'Here'), problems: interpolate.problems }
}

describe('variables', () => {
  it('fills contact fields, custom fields, findings, sender and brand', () => {
    expect(run('text', '{{contact.fields.greeting}} {{ contact.name }}: {{findings.count}}, {{sender.name}}, {{brand.company}}'))
      .toEqual({ result: 'Dobrý deň Jana: 3, Arthur, Acme Ltd', problems: [] })
  })

  it.each([
    ['{{contact.company}}', 'has no value'],
    ['{{contact.country}}', 'has no value'],
    ['{{contact.fields.nope}}', 'has no value'],
    ['{{values.nope}}', 'has no value'],
    ['{{contact.phone}}', 'is not a known variable'],
    ['{{constructor}}', 'is not a known variable'],
    ['{{contact.fields}}', 'is not a known variable'],
    ['{{contact.name.x}}', 'is not a known variable'],
    ['{{}}', 'is not a known variable'],
    ['{{contact.name', 'is not closed'],
    ['contact.name}}', 'is not closed'],
    ['{contact_name}', 'double braces'],
    ['{{{contact.name}}}', 'is not closed'],
    ['{{values.single}}', 'contains a placeholder itself'],
    ['{{values.nested}}', 'contains a placeholder itself']
  ])('names the problem of %s', (template, reason) => {
    const { problems } = run('text', `Hi ${template}!`)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('Here')
    expect(problems[0]).toContain(reason)
  })

  it('reports an empty text only where one is needed', () => {
    expect(run('text', ' ').problems).toEqual(['Here is empty in this language.'])
    expect(run('optional', undefined)).toEqual({ result: '', problems: [] })
  })

  it('takes a link from a value as it is, and escapes a value inside a link', () => {
    expect(run('url', '{{values.url}}').result).toBe('https://norma.example/r/1?x=a b')
    expect(run('url', 'https://x.example/?q={{values.url}}').result)
      .toBe('https://x.example/?q=https%3A%2F%2Fnorma.example%2Fr%2F1%3Fx%3Da%20b')
  })

  it.each(['{{values.script}}', '/relative', 'norma.example', 'data:text/html,x'])('refuses the link %s', (url) => {
    expect(run('url', url).problems[0]).toContain('is not a full link')
  })

  it('lists missing values apart in a design preview, but not mistakes', () => {
    const interpolate = createInterpolator({ values: [], findingsCount: 0, brand }, { design: true })
    interpolate.text('{{contact.name}} {{contact.name}} {{contact.oops}}', 'Here')
    interpolate.url('{{values.url}}', 'Link')
    expect(interpolate.open).toEqual(['{{contact.name}}', '{{values.url}}'])
    expect(interpolate.problems).toEqual(['Here: {{contact.oops}} is not a known variable.'])
  })
})
