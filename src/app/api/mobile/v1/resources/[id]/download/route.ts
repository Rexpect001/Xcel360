export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { fail, preflight, withUser } from '@/lib/mobile/http'

export const OPTIONS = preflight

/**
 * GET the file of one published resource for the app. Needs the app sign-in, the same
 * rule as /api/resources/:id/download on the site (which only accepts a website session,
 * so the app got a sign-in redirect instead of the file). Counts the download.
 */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  return withUser(req, async () => {
    const db = prisma as any
    const resource = await db.resource.findFirst({ where: { id: params.id, published: true } })
    if (!resource?.fileUrl) return fail('This file is no longer available.', 404)

    const upstream = await fetch(resource.fileUrl)
    if (!upstream.ok) return fail('Could not fetch this file. Please try again.', 502)
    // Buffer it: streaming binary files through the function can corrupt them
    const buffer = await upstream.arrayBuffer()
    await db.resource.update({ where: { id: resource.id }, data: { downloads: { increment: 1 } } }).catch(() => {})

    const filename: string = resource.filename ?? resource.title ?? 'download'
    return new Response(buffer, {
      headers: {
        'Content-Type': upstream.headers.get('content-type') ?? 'application/octet-stream',
        'Content-Length': String(buffer.byteLength),
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename).replace(/'/g, '%27')}`,
        'Cache-Control': 'private, no-store',
        'Access-Control-Allow-Origin': '*',
      },
    })
  })
}
