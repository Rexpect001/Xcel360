import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from 'docx'
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'

/**
 * Export an AI draft (CV, SOP, letter...) as a real Word document or PDF.
 * Drafts are plain text with light markdown: "# Heading", "**Heading**" alone on a line,
 * "- bullet" / "• bullet", and **bold** inline. Both formats keep that structure.
 */

type Run = { text: string; bold: boolean }
type Block =
  | { kind: 'heading'; text: string; level: 1 | 2 }
  | { kind: 'bullet'; runs: Run[] }
  | { kind: 'para'; runs: Run[] }
  | { kind: 'gap' }

function runs(line: string): Run[] {
  const out: Run[] = []
  const re = /\*\*(.+?)\*\*/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), bold: false })
    out.push({ text: m[1], bold: true })
    last = m.index + m[0].length
  }
  if (last < line.length) out.push({ text: line.slice(last), bold: false })
  return out.length ? out : [{ text: '', bold: false }]
}

export function parseDraft(text: string): Block[] {
  const blocks: Block[] = []
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    const t = line.trim()
    if (!t) { if (blocks.length && blocks[blocks.length - 1].kind !== 'gap') blocks.push({ kind: 'gap' }); continue }
    const h = t.match(/^(#{1,3})\s+(.*)$/)
    if (h) { blocks.push({ kind: 'heading', text: h[2].replace(/\*\*/g, ''), level: h[1].length === 1 ? 1 : 2 }); continue }
    const boldLine = t.match(/^\*\*([^*]+)\*\*:?$/)
    if (boldLine) { blocks.push({ kind: 'heading', text: boldLine[1], level: 2 }); continue }
    const b = t.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/)
    if (b) { blocks.push({ kind: 'bullet', runs: runs(b[1]) }); continue }
    blocks.push({ kind: 'para', runs: runs(t) })
  }
  while (blocks.length && blocks[blocks.length - 1].kind === 'gap') blocks.pop()
  return blocks
}

export function exportFileName(title: string, ext: 'pdf' | 'docx') {
  const base = title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'xcel360-draft'
  return `${base}.${ext}`
}

// ── Word ────────────────────────────────────────────────────────────────────

export async function draftToDocx(title: string, text: string): Promise<Buffer> {
  const children: Paragraph[] = []
  for (const b of parseDraft(text)) {
    if (b.kind === 'gap') continue
    if (b.kind === 'heading') {
      children.push(new Paragraph({ text: b.text, heading: b.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 } }))
    } else {
      children.push(new Paragraph({
        children: b.runs.map((r) => new TextRun({ text: r.text, bold: r.bold })),
        ...(b.kind === 'bullet' && { bullet: { level: 0 } }),
        spacing: { after: b.kind === 'bullet' ? 60 : 160, line: 300 },
        alignment: AlignmentType.LEFT,
      }))
    }
  }
  const doc = new Document({
    creator: 'Xcel360',
    title,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children }],
  })
  return Packer.toBuffer(doc)
}

// ── PDF ─────────────────────────────────────────────────────────────────────

/** Standard PDF fonts only cover Western characters; swap or drop anything else. */
function safe(font: PDFFont, s: string) {
  const swapped = s.replace(/₦/g, 'NGN ').replace(/[−]/g, '-').replace(/\t/g, '    ')
  let out = ''
  for (const ch of swapped) {
    try { font.encodeText(ch); out += ch } catch { out += '?' }
  }
  return out
}

export async function draftToPdf(title: string, text: string): Promise<Buffer> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(title); pdf.setCreator('Xcel360'); pdf.setProducer('Xcel360')
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const W = 595.28, H = 841.89, M = 64, maxW = W - M * 2
  const ink = rgb(0.08, 0.11, 0.17)
  let page = pdf.addPage([W, H])
  let y = H - M

  const newPage = () => { page = pdf.addPage([W, H]); y = H - M }
  const ensure = (h: number) => { if (y - h < M) newPage() }

  /** Lay out runs with word wrap; returns nothing, advances y. */
  const write = (rs: Run[], size: number, indent = 0, lineGap = 1.45) => {
    const words: { w: string; f: PDFFont }[] = []
    for (const r of rs) for (const w of r.text.split(/(\s+)/)) if (w) words.push({ w, f: r.bold ? bold : regular })
    let line: { w: string; f: PDFFont }[] = []
    let width = 0
    const lh = size * lineGap
    const flush = () => {
      ensure(lh)
      let x = M + indent
      for (const p of line) { const t = safe(p.f, p.w); page.drawText(t, { x, y: y - size, size, font: p.f, color: ink }); x += p.f.widthOfTextAtSize(t, size) }
      y -= lh; line = []; width = 0
    }
    for (const p of words) {
      const t = safe(p.f, p.w)
      const pw = p.f.widthOfTextAtSize(t, size)
      if (/^\s+$/.test(p.w)) { if (line.length) { line.push(p); width += pw } continue }
      if (width + pw > maxW - indent && line.length) { while (line.length && /^\s+$/.test(line[line.length - 1].w)) line.pop(); flush() }
      line.push(p); width += pw
    }
    if (line.length) flush()
  }

  for (const b of parseDraft(text)) {
    if (b.kind === 'gap') { y -= 6; continue }
    if (b.kind === 'heading') {
      const size = b.level === 1 ? 16 : 12.5
      y -= 6; ensure(size * 2)
      write([{ text: b.text, bold: true }], size, 0, 1.4)
      continue
    }
    if (b.kind === 'bullet') {
      ensure(15)
      page.drawText('•', { x: M + 4, y: y - 10.5, size: 10.5, font: regular, color: ink })
      write(b.runs, 10.5, 16)
      continue
    }
    write(b.runs, 10.5)
    y -= 4
  }

  // Footer on every page
  const pages = pdf.getPages()
  pages.forEach((p, i) => {
    const f = `Drafted with Xcel360 · thexcel360.com${pages.length > 1 ? `   ${i + 1}/${pages.length}` : ''}`
    p.drawText(safe(regular, f), { x: M, y: 32, size: 8, font: regular, color: rgb(0.55, 0.6, 0.68) })
  })
  return Buffer.from(await pdf.save())
}
