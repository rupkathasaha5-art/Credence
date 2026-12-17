import 'regenerator-runtime/runtime.js'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import QRCode from 'qrcode'
import type { Branding } from '../../shared/certificates.js'
import type { EventRecord } from '../events/model.js'

const resolve = createRequire(import.meta.url).resolve
const fontBytes = new Map<string, Buffer>()
function fontFile(script: string) {
  const family = script === 'latin' ? 'noto-sans' : 'noto-sans-' + script
  if (!fontBytes.has(script))
    fontBytes.set(
      script,
      readFileSync(
        resolve('@fontsource/' + family + '/files/' + family + '-' + script + '-400-normal.woff'),
      ),
    )
  return fontBytes.get(script)!
}
export class UnsupportedText extends Error {}
export async function renderCertificate(
  event: EventRecord,
  branding: Branding,
  origin: string,
  logo?: Buffer,
  recipient?: { name: string; code: string; issuedAt: Date },
) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const page = doc.addPage([842, 595])
  const ink = rgb(0.15, 0.12, 0.23),
    muted = rgb(0.34, 0.32, 0.41)
  const accent = {
    violet: rgb(0.36, 0.24, 0.57),
    coral: rgb(0.72, 0.23, 0.16),
    forest: rgb(0.09, 0.37, 0.28),
  }[branding.accent]
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold)
  const sans = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const fonts = new Map<string, PDFFont>()
  const glyphs = new Map<PDFFont, Set<number>>()
  function supports(font: PDFFont, ch: string) {
    if (!glyphs.has(font)) glyphs.set(font, new Set(font.getCharacterSet()))
    return glyphs.get(font)!.has(ch.codePointAt(0)!)
  }
  async function centered(
    value: string,
    y: number,
    max: number,
    font: PDFFont,
    color = ink,
    width = 694,
  ) {
    const text = value.replace(/\s+/g, ' ').normalize('NFC')
    const runs: { font: PDFFont; text: string }[] = []
    for (const ch of text) {
      let face = font
      if (!supports(face, ch)) {
        const script = /[\u0980-\u09ff]/.test(ch)
          ? 'bengali'
          : /[\u0900-\u097f]/.test(ch)
            ? 'devanagari'
            : 'latin'
        if (!fonts.has(script))
          fonts.set(script, await doc.embedFont(fontFile(script), { subset: true }))
        face = fonts.get(script)!
        if (!supports(face, ch)) throw new UnsupportedText('Unsupported character')
      }
      const last = runs.at(-1)
      if (last?.font === face) last.text += ch
      else runs.push({ font: face, text: ch })
    }
    const measure = (size: number) =>
      runs.reduce((w, r) => w + r.font.widthOfTextAtSize(r.text, size), 0)
    const size = Math.min(max, width / measure(1))
    let x = (842 - measure(size)) / 2
    for (const run of runs) {
      page.drawText(run.text, { x, y, font: run.font, size, color })
      x += run.font.widthOfTextAtSize(run.text, size)
    }
  }
  const line = (x: number, end: number, y: number, thickness: number) =>
    page.drawLine({ start: { x, y }, end: { x: end, y }, thickness, color: accent })
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: rgb(1, 0.992, 0.977) })
  for (const margin of [17, 24])
    page.drawRectangle({
      x: margin,
      y: margin,
      width: 842 - 2 * margin,
      height: 595 - 2 * margin,
      borderWidth: margin === 17 ? 2 : 0.55,
      borderColor: accent,
    })
  for (const x of [24, 818])
    for (const y of [24, 571]) page.drawCircle({ x, y, size: 4, color: accent })
  line(69, 375, 510, 0.7)
  line(467, 773, 510, 0.7)
  if (logo) {
    const image = await doc.embedPng(logo)
    const fit = image.scaleToFit(78, 60)
    page.drawImage(image, { ...fit, x: 421 - fit.width / 2, y: 510 - fit.height / 2 })
  } else {
    page.drawCircle({ x: 421, y: 510, size: 23, color: accent })
    page.drawText('C', { x: 411, y: 501, font: serif, size: 27, color: rgb(1, 1, 1) })
  }
  await centered(branding.issuer, 462, 15, bold, accent)
  await centered(branding.title, 405, 41, serif)
  await centered('P R E S E N T E D   T O', 368, 10, bold, muted)
  await centered(recipient?.name ?? 'Sample Attendee', 311, 36, serif, accent)
  line(240, 602, 297, 0.65)
  await centered(branding.message, 263, 14, sans, muted)
  await centered(event.name, 223, 25, bold)
  const date = (value: Date) =>
    value.toLocaleDateString('en-US', { timeZone: event.timeZone, dateStyle: 'long' })
  const time = event.startAt.toLocaleTimeString('en-US', {
    timeZone: event.timeZone,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
  await centered(event.type + '  ·  ' + date(event.startAt) + '  ·  ' + time, 193, 13, sans)
  await centered(event.venue, 170, 13, sans, muted)
  line(69, 628, 139, 0.65)
  const code = recipient?.code ?? 'PREVIEW'
  const url = new URL('/verify/' + code, origin).href
  const qr = await doc.embedPng(await QRCode.toBuffer(url, { scale: 10, margin: 4 }))
  page.drawImage(qr, { x: 655, y: 43, width: 116, height: 116 })
  page.drawText(recipient ? 'ISSUE DATE' : 'PREVIEW  /  NOT ISSUED', {
    x: 70,
    y: 109,
    size: 10,
    font: bold,
    color: accent,
  })
  page.drawText(date(recipient?.issuedAt ?? new Date()), {
    x: 70,
    y: 85,
    size: 14,
    font: sans,
    color: ink,
  })
  page.drawText('VERIFICATION CODE', { x: 310, y: 109, size: 10, font: bold, color: accent })
  page.drawText(code, { x: 310, y: 85, size: 11, font: bold, color: ink })
  page.drawText('C R E D E N C E', { x: 70, y: 50, size: 9, font: bold, color: muted })
  return Buffer.from(await doc.save())
}
