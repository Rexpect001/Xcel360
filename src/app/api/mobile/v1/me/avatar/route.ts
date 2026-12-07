export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { fail, ok, preflight, readJson, withUser } from '@/lib/mobile/http'
import { deleteBlobByUrl, putBlob } from '@/lib/blob-storage'

export const OPTIONS = preflight

const MAX_BYTES = 2 * 1024 * 1024
const AVATAR_PREFIX = 'avatars/'

/** Image type from the file's first bytes, so a renamed file can't slip through. */
function sniff(buf: Buffer): { type: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' }
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: 'image/png', ext: 'png' }
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' }
  return null
}

/** POST { image: base64 } -> stores the signed-in student's profile picture and returns its URL. */
export async function POST(req: Request) {
  return withUser(req, async (user) => {
    const body = await readJson(req)
    const raw = typeof body?.image === 'string' ? body.image.replace(/^data:[^;]+;base64,/, '') : ''
    if (!raw) return fail('Choose a photo first.')
    const buf = Buffer.from(raw, 'base64')
    if (buf.length > MAX_BYTES) return fail('That photo is too large. Please choose a smaller one.')
    const kind = sniff(buf)
    if (!kind) return fail('Please choose a JPG, PNG or WebP photo.')

    const before = await prisma.user.findUnique({ where: { id: user.id }, select: { image: true } })
    const { url } = await putBlob(`${AVATAR_PREFIX}${user.id}.${kind.ext}`, buf, { contentType: kind.type })
    await prisma.user.update({ where: { id: user.id }, data: { image: url } })
    // Replace, don't pile up: remove the previous upload (a Google photo URL is left alone)
    await deleteBlobByUrl(before?.image, AVATAR_PREFIX)
    return ok({ image: url })
  })
}

/** DELETE -> removes the profile picture; the app falls back to the initial. */
export async function DELETE(req: Request) {
  return withUser(req, async (user) => {
    const before = await prisma.user.findUnique({ where: { id: user.id }, select: { image: true } })
    await prisma.user.update({ where: { id: user.id }, data: { image: null } })
    await deleteBlobByUrl(before?.image, AVATAR_PREFIX)
    return ok({ image: null })
  })
}
