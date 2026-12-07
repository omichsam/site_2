// A small SMTP client for sending through a normal mailbox, such as a cPanel
// mailbox (mail.yourdomain.com, port 465 with SSL or 587 with STARTTLS).
// Uses Cloudflare's TCP sockets. Port 25 is blocked on Workers; 465 and 587 work.
import { connect } from 'cloudflare:sockets'

export interface SmtpConfig { host: string; port: number; security: 'tls' | 'starttls' | 'none'; user: string; pass: string }
export interface SmtpMessage {
  fromName: string; fromEmail: string; to: string[]; cc?: string[]; bcc?: string[]
  subject: string; text: string; html: string; replyTo?: string
  attachments?: { name: string; type: string; content: Uint8Array }[]
  important?: boolean
}

const enc = new TextEncoder()
const b64 = (s: string) => btoa(String.fromCharCode(...enc.encode(s)))
/** Base64 in lines of 76 characters, as mail expects. */
const b64Lines = (s: string) => (b64(s).match(/.{1,76}/g) ?? []).join('\r\n')
/** Bytes as base64 in lines of 76 characters. */
function bytesLines(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return (btoa(s).match(/.{1,76}/g) ?? []).join('\r\n')
}
/** A header value that may contain non-ASCII text. */
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`)
const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

class Conn {
  private buf = ''
  private reader: ReadableStreamDefaultReader<Uint8Array>
  private writer: WritableStreamDefaultWriter<Uint8Array>
  private dec = new TextDecoder()
  constructor(public socket: Socket) {
    this.reader = socket.readable.getReader()
    this.writer = socket.writable.getWriter()
  }
  release() { this.reader.releaseLock(); this.writer.releaseLock() }
  async write(line: string) { await this.writer.write(enc.encode(line)) }
  /** One full reply (multi-line replies end with "250 " rather than "250-"). */
  async reply(expect: number[]): Promise<string> {
    const lines: string[] = []
    for (;;) {
      let nl = this.buf.indexOf('\r\n')
      while (nl === -1) {
        const { value, done } = await this.reader.read()
        if (done) throw new Error('The mail server closed the connection.')
        this.buf += this.dec.decode(value, { stream: true })
        nl = this.buf.indexOf('\r\n')
      }
      const line = this.buf.slice(0, nl)
      this.buf = this.buf.slice(nl + 2)
      lines.push(line)
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) break
    }
    const code = Number(lines[lines.length - 1].slice(0, 3))
    if (!expect.includes(code)) throw new Error(`Mail server said: ${lines.join(' ').slice(0, 200)}`)
    return lines.join('\n')
  }
  async cmd(line: string, expect: number[]) { await this.write(`${line}\r\n`); return this.reply(expect) }
}

function build(m: SmtpMessage) {
  const boundary = `b_${crypto.randomUUID()}`
  const mixed = `m_${crypto.randomUUID()}`
  const files = m.attachments ?? []
  const domain = m.fromEmail.split('@')[1] ?? 'localhost'
  // BCC addresses get the email (RCPT TO) but never appear in the headers.
  const headers = [
    `From: ${word(clean(m.fromName))} <${m.fromEmail}>`,
    `To: ${m.to.map((x) => `<${x}>`).join(', ')}`,
    ...(m.cc?.length ? [`Cc: ${m.cc.map((x) => `<${x}>`).join(', ')}`] : []),
    ...(m.important ? ['X-Priority: 1 (Highest)', 'Importance: high'] : []),
    `Subject: ${word(clean(m.subject))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    ...(m.replyTo ? [`Reply-To: <${m.replyTo}>`] : []),
    'MIME-Version: 1.0',
  ]
  const part = (type: string, body: string) => [`--${boundary}`, `Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', b64Lines(body)].join('\r\n')
  const alternative = [part('text/plain', m.text), part('text/html', m.html), `--${boundary}--`].join('\r\n')
  if (!files.length) return [...headers, `Content-Type: multipart/alternative; boundary="${boundary}"`, '', alternative, ''].join('\r\n')
  // With attachments: multipart/mixed holding the text and HTML pair, then each file.
  const fileName = (n: string) => word(clean(n).replace(/["\\]/g, '_'))
  return [
    ...headers, `Content-Type: multipart/mixed; boundary="${mixed}"`, '',
    `--${mixed}`, `Content-Type: multipart/alternative; boundary="${boundary}"`, '', alternative,
    ...files.map((f) => [`--${mixed}`, `Content-Type: ${f.type}; name="${fileName(f.name)}"`, `Content-Disposition: attachment; filename="${fileName(f.name)}"`, 'Content-Transfer-Encoding: base64', '', bytesLines(f.content)].join('\r\n')),
    `--${mixed}--`, '',
  ].join('\r\n')
}

async function run(cfg: SmtpConfig, m: SmtpMessage) {
  const secureTransport = cfg.security === 'tls' ? 'on' : cfg.security === 'starttls' ? 'starttls' : 'off'
  let socket = connect({ hostname: cfg.host, port: cfg.port }, { secureTransport, allowHalfOpen: false })
  let c = new Conn(socket)
  try {
    await c.reply([220])
    await c.cmd('EHLO avenyra-portal', [250])
    if (cfg.security === 'starttls') {
      await c.cmd('STARTTLS', [220])
      c.release()
      socket = socket.startTls()
      c = new Conn(socket)
      await c.cmd('EHLO avenyra-portal', [250])
    }
    if (cfg.user) await c.cmd(`AUTH PLAIN ${b64(`\u0000${cfg.user}\u0000${cfg.pass}`)}`, [235])
    await c.cmd(`MAIL FROM:<${m.fromEmail}>`, [250])
    for (const r of [...m.to, ...(m.cc ?? []), ...(m.bcc ?? [])]) await c.cmd(`RCPT TO:<${r}>`, [250, 251])
    await c.cmd('DATA', [354])
    // Lines starting with a dot are doubled, so they are not read as the end of the message.
    const data = build(m).replace(/\r\n\./g, '\r\n..')
    await c.write(`${data}\r\n.\r\n`)
    const done = await c.reply([250])
    await c.cmd('QUIT', [221]).catch(() => '')
    return done.match(/queued as (\S+)/i)?.[1] ?? 'sent'
  } finally {
    try { await socket.close() } catch { /* already closed */ }
  }
}

/** Sends one message. Gives up after 20 seconds. */
export function smtpSend(cfg: SmtpConfig, m: SmtpMessage): Promise<string> {
  return Promise.race([
    run(cfg, m),
    new Promise<string>((_, reject) => setTimeout(() => reject(new Error(`No answer from ${cfg.host}:${cfg.port} within 20 seconds. Check the host, port and security setting.`)), 20000)),
  ])
}
