export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { ok, preflight } from '@/lib/mobile/http'

export const OPTIONS = preflight

/**
 * GET the published templates and guides (same list as /resources on the site).
 * Public. Each file opens through /api/resources/:id/download, which counts the download.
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
    downloadPath: `/api/resources/${r.id}/download`,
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
