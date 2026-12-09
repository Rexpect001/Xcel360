import prisma from '@/lib/prisma'
import { deleteBlobByUrl, putBlob } from '@/lib/blob-storage'

/**
 * Profile pictures, shared by the website (/api/profile/avatar) and the app
 * (/api/mobile/v1/me/avatar). Stored on the account, so the picture shows
 * everywhere: profile, navbar, app and next to comments.
 */

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024
const AVATAR_PREFIX = 'avatars/'

/** Image type from the file's first bytes, so a renamed file can't slip through. */
function sniff(buf: Buffer): { type: string; ext: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' }
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: 'image/png', ext: 'png' }
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' }
  return null
}

/** Saves a base64 (or data-URI) image as the user's picture. Returns the URL or a reason. */
export async function saveAvatar(userId: string, image: unknown): Promise<{ ok: true; image: string } | { ok: false; error: string }> {
  const raw = typeof image === 'string' ? image.replace(/^data:[^;]+;base64,/, '') : ''
  if (!raw) return { ok: false, error: 'Choose a photo first.' }
  const buf = Buffer.from(raw, 'base64')
  if (buf.length > AVATAR_MAX_BYTES) return { ok: false, error: 'That photo is too large. Please choose a smaller one.' }
  const kind = sniff(buf)
  if (!kind) return { ok: false, error: 'Please choose a JPG, PNG or WebP photo.' }

  const before = await prisma.user.findUnique({ where: { id: userId }, select: { image: true } })
  const { url } = await putBlob(`${AVATAR_PREFIX}${userId}.${kind.ext}`, buf, { contentType: kind.type })
  await prisma.user.update({ where: { id: userId }, data: { image: url } })
  // Replace, don't pile up: remove the previous upload (a Google photo URL is left alone)
  await deleteBlobByUrl(before?.image, AVATAR_PREFIX)
  return { ok: true, image: url }
}

/** Removes the picture; everything falls back to the initial. */
export async function removeAvatar(userId: string) {
  const before = await prisma.user.findUnique({ where: { id: userId }, select: { image: true } })
  await prisma.user.update({ where: { id: userId }, data: { image: null } })
  await deleteBlobByUrl(before?.image, AVATAR_PREFIX)
}
