// files.js: reading files in the browser — Word (.docx), Excel (.xlsx), CSV and PDF (as base64).
// Shared by the admin site (app.js) and the employer portal (client.js), so both read documents
// and spreadsheets the same way and a fix here reaches both.

/** The files inside a .docx or .xlsx (a zip), as text. `want` picks which. */
export async function unzipText(buf, want) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder()
  let end = -1
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break }
  if (end < 0) throw new Error('This file could not be opened. Save it as a Word (.docx) or Excel (.xlsx) file and try again.')
  const count = dv.getUint16(end + 10, true)
  let p = dv.getUint32(end + 16, true)
  const out = {}
  for (let n = 0; n < count && dv.getUint32(p, true) === 0x02014b50; n++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true)
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), noteLen = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true)
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen))
    p += 46 + nameLen + extraLen + noteLen
    if (!want(name)) continue
    const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true)
    const data = u8.subarray(start, start + size)
    if (method === 0) out[name] = dec.decode(data)
    else if (method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('This browser can’t open Word or Excel files. Update it, or save the file as CSV or paste the text.')
      out[name] = await new Response(new Response(data.slice()).body.pipeThrough(new DecompressionStream('deflate-raw'))).text()
    }
  }
  return out
}
export const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16))).replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(Number(x))).replace(/&amp;/g, '&')

/** The text of a Word document: one line per paragraph, bullets marked, table rows as "cell: cell". */
export async function docxToText(buf) {
  const files = await unzipText(buf, (n) => n === 'word/document.xml')
  let xml = files['word/document.xml']
  if (!xml) throw new Error('This doesn’t look like a Word document.')
  const runs = (part) => { let s = ''; for (const m of part.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br[^>]*\/>|<w:cr\/>/g)) s += m[1] !== undefined ? m[1] : m[0].startsWith('<w:tab') ? ' ' : '\n'; return s }
  // Table rows become one line, so "Location | Nairobi" reads as "Location: Nairobi".
  xml = xml.replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, (row) => {
    const cells = row.split(/<\/w:tc>/).slice(0, -1).map((c) => c.split(/<\/w:p>/).map(runs).map((x) => x.trim()).filter(Boolean).join(' ')).filter(Boolean)
    return `<w:p><w:r><w:t>${cells.join(cells.length === 2 ? ': ' : ' | ')}</w:t></w:r></w:p>`
  })
  return xmlText(xml.split(/<\/w:p>/).map((p) => { const t = runs(p).trim(); return t && /<w:numPr>/.test(p) ? `• ${t}` : t }).join('\n')).replace(/\n{3,}/g, '\n\n').trim()
}

/** The first sheet of an Excel workbook as rows of text. Dates stay as Excel day numbers (see sheetDate). */
export async function xlsxToRows(buf) {
  const files = await unzipText(buf, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
  const shared = (files['xl/sharedStrings.xml'] || '').split(/<\/si>/).slice(0, -1).map((si) => xmlText([...si.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join('')))
  // The first sheet in the workbook's order.
  let sheet = ''
  const first = (files['xl/workbook.xml'] || '').match(/<sheet\b[^>]*r:id="([^"]+)"/)
  if (first) { const t = (files['xl/_rels/workbook.xml.rels'] || '').match(new RegExp(`Id="${first[1]}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${first[1]}"`)); if (t) sheet = `xl/${(t[1] || t[2]).replace(/^\/?xl\//, '')}` }
  const xml = files[sheet] || files[Object.keys(files).filter((n) => n.startsWith('xl/worksheets/')).sort()[0]]
  if (!xml) throw new Error('This workbook has no sheets.')
  const col = (ref) => [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
  const rows = []
  for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = []
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (cm[1].match(/\br="([A-Z]+)\d+"/) || [])[1]
      const type = (cm[1].match(/\bt="(\w+)"/) || [])[1]
      const inner = cm[2] || ''
      const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1]
      let value = ''
      if (type === 's') value = shared[Number(v)] ?? ''
      else if (type === 'inlineStr') value = xmlText([...inner.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join(''))
      else if (type === 'b') value = v === '1' ? 'Yes' : 'No'
      else value = v != null ? xmlText(v) : ''
      row[ref ? col(ref) : row.length] = value
    }
    rows.push(Array.from(row, (x) => x ?? ''))
  }
  return rows
}

/** CSV (comma, semicolon or tab separated; quotes and line breaks in cells allowed). */
export function csvToRows(text) {
  text = text.replace(/^﻿/, '')
  const head = text.slice(0, text.indexOf('\n') + 1 || undefined)
  const sep = [',', ';', '\t'].map((s) => [s, head.split(s).length]).sort((a, b) => b[1] - a[1])[0][0]
  const rows = []; let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (ch === '"') quoted = false; else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim()))
}

/** A date from a spreadsheet cell: an Excel day number, 2027-01-15, 15/01/2027 or 15 Jan 2027. */
export function sheetDate(v) {
  const s = String(v || '').trim()
  if (!s) return ''
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5); return d.toISOString().slice(0, 10) }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/)
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = s.replace(/(\d)(st|nd|rd|th)\b/i, '$1').match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})$/)
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  if (m && months.includes(m[2].toLowerCase())) return `${m[3]}-${String(months.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null // not understood
}

export const readAsBuffer = (file) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => no(new Error('The file could not be read.')); fr.readAsArrayBuffer(file) })
export const readAsText = (file) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => no(new Error('The file could not be read.')); fr.readAsText(file) })
export const bufToBase64 = (buf) => { const u8 = new Uint8Array(buf); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s) }
