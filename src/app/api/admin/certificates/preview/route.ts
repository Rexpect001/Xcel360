export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { resolveTemplate } from '@/lib/certificates/generate'
import { generateCertificatePdf } from '@/lib/certificates/pdf'

/** A sample certificate in the event's saved design. Nothing is stored, numbered or emailed. */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin('/certificates')
  } catch {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const eventId = req.nextUrl.searchParams.get('eventId') ?? ''
  const event = eventId ? await prisma.event.findUnique({ where: { id: eventId }, select: { title: true, date: true } }) : null
  if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })
  try {
    const template = await resolveTemplate(eventId)
    const pdf = await generateCertificatePdf({
      fullName: 'Adaeze Anku', eventName: event.title, eventDate: event.date, certificateId: 'XCL360-SAMPLE',
      issueDate: new Date(), certificateType: template.certificateType, verifyUrl: 'https://thexcel360.com/certificate',
    }, template)
    return new NextResponse(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="certificate-sample.pdf"', 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    console.error('[certificate preview]', e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Preview failed' }, { status: 500 })
  }
}
