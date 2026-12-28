export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { draftToDocx, draftToPdf, exportFileName } from '@/lib/draft-export'

/** GET ?format=pdf|docx -> the draft as a real Word document or PDF (website). */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const session = await getAuth()
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
  const format = req.nextUrl.searchParams.get('format') === 'docx' ? 'docx' : 'pdf'
  const draft = await prisma.writingDraft.findFirst({ where: { id: params.id, userId }, select: { title: true, output: true } })
  if (!draft) return NextResponse.json({ error: 'Draft not found.' }, { status: 404 })
  const file = format === 'docx' ? await draftToDocx(draft.title, draft.output ?? '') : await draftToPdf(draft.title, draft.output ?? '')
  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf',
      'Content-Disposition': `attachment; filename="${exportFileName(draft.title, format)}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
