import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { simpleParser } from 'mailparser'
import { SMTPServer } from 'smtp-server'

/** Takes every mail the demo sends and writes it to `.mails/`. Nothing leaves this machine. */
const directory = join(process.cwd(), '.mails')
mkdirSync(directory, { recursive: true })

const server = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  onData: (stream, _, done) => {
    simpleParser(stream).then((mail) => {
      const file = join(directory, String(Date.now()))
      writeFileSync(`${file}.html`, mail.html || '')
      writeFileSync(`${file}.txt`, mail.text ?? '')
      const to = [mail.to ?? []].flat().map(({ text }) => text).join(', ')
      console.log(`"${mail.subject}" to ${to}\n  ${file}.html`)
      done()
    }, done)
  }
})

server.listen(1025, '127.0.0.1', () => console.log('Catching mails on localhost:1025'))
