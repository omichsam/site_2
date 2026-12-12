// A small PDF writer for invoices and receipts: A4 pages, Helvetica and Helvetica-Bold (built into
// every PDF reader, so nothing is embedded), text, filled boxes and lines. No dependencies.
//
// Coordinates are from the top-left in points (1/72 inch), and converted to PDF's bottom-left.

const W = 595.28, H = 841.89

// Helvetica widths (per 1000 em) for ASCII 32–126; anything else counts as 556.
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]

// Characters outside Latin-1 that WinAnsiEncoding has, by their byte.
const WIN: Record<string, number> = { '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '…': 0x85, '€': 0x80, '™': 0x99 }

/** Text as WinAnsi bytes (one char per byte), with PDF escapes. */
function enc(s: string) {
  let out = ''
  for (const ch of String(s)) {
    let c = WIN[ch] ?? ch.charCodeAt(0)
    if (c > 255) c = 63 // ?
    if (c === 40 || c === 41 || c === 92) out += `\\${String.fromCharCode(c)}`
    else if (c < 32) out += ' '
    else out += String.fromCharCode(c)
  }
  return out
}

export type RGB = [number, number, number]
export const hex = (h: string): RGB => { const n = parseInt(h.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] }
const col = (c: RGB) => c.map((v) => v.toFixed(3)).join(' ')

export class Pdf {
  private pages: string[][] = [[]]
  get page() { return this.pages[this.pages.length - 1] }
  readonly width = W
  readonly height = H

  /** Width of text in points. */
  measure(s: string, size: number, bold = false) {
    let w = 0
    for (const ch of String(s)) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? HELV[c - 32] : 556 }
    return (w * size * (bold ? 1.04 : 1)) / 1000
  }

  text(x: number, y: number, s: string, o: { size?: number; bold?: boolean; color?: RGB; align?: 'left' | 'right' | 'center' } = {}) {
    const size = o.size ?? 10
    const w = o.align && o.align !== 'left' ? this.measure(s, size, o.bold) : 0
    const left = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x
    this.page.push(`BT /${o.bold ? 'F2' : 'F1'} ${size} Tf ${col(o.color ?? [0.11, 0.09, 0.19])} rg ${left.toFixed(2)} ${(H - y).toFixed(2)} Td (${enc(s)}) Tj ET`)
  }

  /** Breaks text into lines no wider than maxWidth. */
  wrap(s: string, size: number, maxWidth: number, bold = false) {
    const lines: string[] = []
    for (const para of String(s).split(/\r?\n/)) {
      let line = ''
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word
        if (this.measure(next, size, bold) > maxWidth && line) { lines.push(line); line = word } else line = next
      }
      lines.push(line)
    }
    return lines
  }

  rect(x: number, y: number, w: number, h: number, fill: RGB) {
    this.page.push(`${col(fill)} rg ${x.toFixed(2)} ${(H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`)
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB = [0.9, 0.89, 0.94], width = 0.8) {
    this.page.push(`${col(color)} RG ${width} w ${x1.toFixed(2)} ${(H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(H - y2).toFixed(2)} l S`)
  }

  addPage() { this.pages.push([]) }

  /** The finished file. */
  bytes(title = 'Document') {
    const objs: string[] = []
    const add = (s: string) => { objs.push(s); return objs.length }
    add('<< /Type /Catalog /Pages 2 0 R >>')
    add('') // pages, filled in below
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    const kids: number[] = []
    for (const ops of this.pages) {
      const stream = ops.join('\n')
      const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`))
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
    const info = add(`<< /Title (${enc(title)}) /Producer (Avenyra Portal) >>`)
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
    const offsets: number[] = []
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
    const xref = out.length
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`
    const bytes = new Uint8Array(out.length)
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255
    return bytes
  }
}
