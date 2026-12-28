export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { fail, preflight, withUser } from '@/lib/mobile/http'
import { draftToDocx, draftToPdf, exportFileName } from '@/lib/draft-export'

export const OPTIONS = preflight

/** GET ?format=pdf|docx -> the draft as a real Word document or PDF (app). */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async (user) => {
    const format = new URL(req.url).searchParams.get('format') === 'docx' ? 'docx' : 'pdf'
    const draft = await prisma.writingDraft.findFirst({ where: { id: params.id, userId: user.id }, select: { title: true, output: true } })
    if (!draft) return fail('Draft not found.', 404)
    const file = format === 'docx' ? await draftToDocx(draft.title, draft.output ?? '') : await draftToPdf(draft.title, draft.output ?? '')
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf',
        'Content-Disposition': `attachment; filename="${exportFileName(draft.title, format)}"`,
        'Cache-Control': 'private, no-store',
      },
    })
  })
}
