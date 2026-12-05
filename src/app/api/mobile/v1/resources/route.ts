export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { ok, preflight } from '@/lib/mobile/http'

export const OPTIONS = preflight

/**
 * GET the published templates and guides (same list as /resources on the site).
 * Public list. Files download through /api/mobile/v1/resources/:id/download, which needs the app sign-in.
 */
export async function GET() {
  const rows = await (prisma as any).resource.findMany({
    where: { published: true, fileUrl: { not: '' } },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    select: { id: true, title: true, description: true, category: true, fileType: true, fileSize: true, filename: true },
  })
  return ok(rows.map((r: any) => ({
    id: r.id,
    title: r.title,
    description: r.description ?? null,
    category: r.category || 'Other',
    kind: kindOf(r.fileType, r.filename),
    size: r.fileSize ?? null,
    ext: extOf(r.filename),
    downloadPath: `/api/mobile/v1/resources/${r.id}/download`,
  })))
}

/** "pdf" | "doc" | "text" | "link": drives the icon in the app. */
function kindOf(type: string | null, name: string | null): 'pdf' | 'doc' | 'text' | 'link' {
  const t = `${type ?? ''} ${name ?? ''}`.toLowerCase()
  if (t.includes('pdf')) return 'pdf'
  if (t.includes('word') || /\.docx?\b/.test(t)) return 'doc'
  if (t.includes('text/')) return 'text'
  return 'link'
}

/** The real file extension ("pdf", "docx", "doc"...), so the phone opens it with the right app. */
function extOf(name: string | null): string | null {
  const m = (name ?? '').toLowerCase().match(/\.([a-z0-9]{2,5})$/)
  return m ? m[1] : null
}
