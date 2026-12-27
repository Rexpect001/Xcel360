import { readFileSync } from 'fs'
import { join } from 'path'
import { PDFDocument, rgb, RGB, PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import QRCode from 'qrcode'
import { applyPlaceholders, embedRemoteImage, fmtDate, toDisplayName } from './pdf'
import type { CertificateData, CertificateTemplateData } from './pdf'

/**
 * "Blue panels" certificate: navy corners, the wave running off the right edge, up to two
 * signatures, and the certificate number and issue date beside the QR code.
 * The corners and wave are one vector page (panels/frame.pdf). Positions below are in pixels
 * from the top left of the 1123 x 794 px layout and are converted to points when drawn.
 */
const DIR = join(process.cwd(), 'src', 'lib', 'certificates', 'panels')
const cache = new Map<string, Buffer>()
function asset(name: string): Buffer {
  let b = cache.get(name)
  if (!b) { b = readFileSync(join(DIR, name)); cache.set(name, b) }
  return b
}

const PAGE_W = 842, PAGE_H = 595
const K = PAGE_W / 1123
const NAVY = rgb(0.055, 0.165, 0.361)  // #0e2a5c
const TEXT = rgb(0.2, 0.251, 0.353)    // #33405a
const MUTED = rgb(0.357, 0.404, 0.502) // #5b6780
const LINE = rgb(0.769, 0.804, 0.867)  // #c4cddd
const MIDDLE = 561.5

export async function generatePanelsPdf(data: CertificateData, template: CertificateTemplateData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(`${data.certificateType}: ${toDisplayName(data.fullName)}`)
  const page = pdf.addPage([PAGE_W, PAGE_H])
  const font = (name: string) => pdf.embedFont(asset(name), { subset: true })
  const [regular, bold, title, serif] = await Promise.all(['Inter-Regular.ttf', 'Inter-Bold.ttf', 'SourceSerif4-SemiBold.ttf', 'SourceSerif4-Medium.ttf'].map(font))

  const [frame] = await pdf.embedPdf(asset('frame.pdf'))
  page.drawPage(frame, { x: 0, y: 0, width: PAGE_W, height: PAGE_H })

  const width = (t: string, f: PDFFont, size: number) => f.widthOfTextAtSize(t, size)
  const fit = (t: string, f: PDFFont, size: number, max: number, min: number) => {
    while (size > min && width(t, f, size) > max) size -= 0.5
    return size
  }
  /** Text with its baseline at `y`; `x` is the middle unless left is set. */
  const text = (t: string, x: number, y: number, f: PDFFont, size: number, color: RGB, left = false) =>
    page.drawText(t, { x: (left ? x : x - width(t, f, size) / 2) * K, y: PAGE_H - y * K, size: size * K, font: f, color })
  const line = (x1: number, y1: number, x2: number, y2: number, thickness: number, color: RGB) =>
    page.drawLine({ start: { x: x1 * K, y: PAGE_H - y1 * K }, end: { x: x2 * K, y: PAGE_H - y2 * K }, thickness: thickness * K, color })
  const image = (img: Parameters<typeof page.drawImage>[0], x: number, y: number, w: number, h: number) =>
    page.drawImage(img, { x: x * K, y: PAGE_H - (y + h) * K, width: w * K, height: h * K })

  // Logos: the partner's (when there is one), then Xcel
  const xcel = await pdf.embedPng(asset('xcel.png'))
  const partner = template.logoUrl ? await embedRemoteImage(pdf, template.logoUrl) : null
  if (partner) {
    const scale = Math.min(134 / partner.height, 200 / partner.width)
    const w = partner.width * scale, h = partner.height * scale
    const x = MIDDLE - (w + 53 + 128) / 2
    image(partner, x, 93 - h / 2, w, h)
    line(x + w + 26, 54, x + w + 26, 132, 1, LINE)
    image(xcel, x + w + 53, 93 - (128 * xcel.height / xcel.width) / 2, 128, 128 * xcel.height / xcel.width)
  } else {
    image(xcel, MIDDLE - 90, 93 - (180 * xcel.height / xcel.width) / 2, 180, 180 * xcel.height / xcel.width)
  }

  text(data.certificateType, MIDDLE, 250, title, fit(data.certificateType, title, 57, 640, 24), NAVY)
  text('This is to certify that', MIDDLE, 301, regular, 16.5, TEXT)

  const name = toDisplayName(data.fullName).normalize('NFC')
  // The serif has no Hausa hooked letters; use Inter for the whole name rather than print empty boxes
  const has = new Set(serif.getCharacterSet())
  const nameFont = Array.from(name).every((ch) => has.has(ch.codePointAt(0)!)) ? serif : regular
  text(name, MIDDLE, 366, nameFont, fit(name, nameFont, 56, 650, 18), NAVY)

  // The sentence, in lines of similar length; long text gets smaller instead of running into the date
  const words = applyPlaceholders(template.bodyText?.trim() || 'took part in {{EVENT_NAME}}.', data).normalize('NFC').split(/\s+/)
  const wrap = (size: number, max: number) => {
    const lines: string[] = []
    for (const w of words) {
      const last = lines[lines.length - 1]
      if (last !== undefined && width(`${last} ${w}`, regular, size) <= max) lines[lines.length - 1] = `${last} ${w}`
      else lines.push(w)
    }
    return lines
  }
  let size = 19
  while (size > 11 && wrap(size, 640).length * size * 1.65 > 95) size -= 0.5
  const count = wrap(size, 640).length
  let max = 640
  while (max > 200 && wrap(size, max - 10).length === count) max -= 10
  wrap(size, max).forEach((l, i) => text(l, MIDDLE, 411 + i * size * 1.65, regular, size, TEXT))

  const fact = (label: string, value: string, x: number) => {
    text(label, x, 531, regular, 13, MUTED)
    text(value, x, 554, bold, fit(value, bold, 17, 300, 10), NAVY)
  }
  const speaker = template.speaker?.trim()
  if (speaker) { fact('Date', fmtDate(data.eventDate), 412); fact('Main speaker', speaker, 695) }
  else fact('Date', fmtDate(data.eventDate), MIDDLE)

  // Signatures
  const signers = [
    { url: template.signature2Url, name: template.signature2Name, title: template.signature2Title },
    { url: template.signatureUrl, name: template.signatureName, title: template.signatureTitle },
  ].filter((s) => s.url || s.name)
  for (let i = 0; i < signers.length; i++) {
    const s = signers[i], x = 195 + i * 290
    const img = s.url ? await embedRemoteImage(pdf, s.url) : null
    // A certificate must not go out with an empty line because a picture failed to load
    if (s.url && !img) throw new Error(`Could not load the signature of ${s.name || 'the signer'}`)
    if (img) {
      const scale = Math.min(92 / img.height, 220 / img.width)
      image(img, x - (img.width * scale) / 2, 683 - img.height * scale, img.width * scale, img.height * scale)
    }
    line(x - 115, 669, x + 115, 669, 1.5, NAVY)
    if (s.name) text(s.name, x, 695, bold, fit(s.name, bold, 16, 260, 9), NAVY)
    if (s.title) text(s.title, x, 715, regular, fit(s.title, regular, 13, 270, 8), MUTED)
  }

  const qr = await pdf.embedPng(await QRCode.toBuffer(data.verifyUrl, { margin: 0, width: 400, color: { dark: '#0E2A5C' } }))
  image(qr, 762, 626, 100, 100)
  text('Certificate No.', 878, 650, regular, 13, MUTED, true)
  text(data.certificateId, 878, 669, bold, 14, NAVY, true)
  text('Issued', 878, 694, regular, 13, MUTED, true)
  text(fmtDate(data.issueDate), 878, 713, bold, 14, NAVY, true)

  return pdf.save()
}
