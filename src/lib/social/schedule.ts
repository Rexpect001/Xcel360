import prisma from '@/lib/prisma'
import { lagosDay, writeToday } from './day'
import {
  BufferError, NETWORKS, bufferConnected, createPost, deletePost, listChannels, postInput, postStatuses, uploadPicture,
  type BufferChannel, type Sent,
} from './buffer'
import { postPicture } from './picture'

/** Sends today's posts to Buffer at their planned times, takes them back, and follows what happened to them. */

const KEY = 'buffer_settings' // SiteSetting: { ids: channels staff chose, auto: post every day without asking }
export const HOURS = [8, 10, 12, 13, 15, 17, 18, 20] // Lagos time, one per slot; day.ts puts jobs at 12 and 17
const SOON_MS = 10 * 60_000 // a post whose time has passed goes out this long from now
const GAP_MS = 60 * 60_000 // late posts go out an hour apart
const X_MAX = 280

/** X counts a link as 23 characters. */
const xLength = (t: string) => Array.from(t.replace(/https?:\/\/\S+/g, 'x'.repeat(23))).length
const reason = (e: unknown) => (e instanceof BufferError ? e.message : 'Something went wrong. Try again.')

async function settings(): Promise<{ ids: string[]; auto: boolean }> {
  const row = await prisma.siteSetting.findUnique({ where: { key: KEY } })
  try {
    const v = JSON.parse(row?.value ?? '{}') as { ids?: unknown; auto?: unknown }
    return { ids: Array.isArray(v.ids) ? v.ids.filter((x): x is string => typeof x === 'string') : [], auto: v.auto === true }
  } catch { return { ids: [], auto: false } }
}

/** What the page needs to know about the connection. Nothing is chosen until staff choose it, so posts can't reach the wrong brand's account. */
export async function bufferState() {
  if (!bufferConnected()) return { connected: false, error: null, auto: false, channels: [] }
  try {
    const [all, { ids, auto }] = await Promise.all([listChannels(), settings()])
    return {
      connected: true, error: null, auto,
      channels: all.map((c) => ({ id: c.id, name: c.name, label: NETWORKS[c.service].label, ready: c.ready, chosen: ids.includes(c.id) })),
    }
  } catch (e) {
    if (!(e instanceof BufferError)) console.error('[buffer]', e)
    return { connected: true, error: reason(e), auto: false, channels: [] }
  }
}
export type BufferState = Awaited<ReturnType<typeof bufferState>>

export async function saveSettings(ids: string[], auto: boolean) {
  const value = JSON.stringify({ ids, auto })
  await prisma.siteSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } })
}

/** The planned time of each slot, or the next free time from now for slots already past. */
export function plannedTimes(day: string, slots: number[], taken: Date[], now = Date.now()): Map<number, Date> {
  const out = new Map<number, Date>()
  const used = taken.map((d) => d.getTime())
  for (const slot of slots) { // Lagos is UTC+1 all year
    const t = Date.parse(`${day}T00:00:00Z`) + ((HOURS[slot] ?? 20) - 1) * 36e5
    if (t > now + SOON_MS) { out.set(slot, new Date(t)); used.push(t) }
  }
  for (const slot of slots) {
    if (out.has(slot)) continue
    let t = Math.ceil((now + SOON_MS) / 6e4) * 6e4
    for (let clash = true; clash;) {
      const near = used.filter((u) => Math.abs(u - t) < GAP_MS)
      clash = near.length > 0
      if (clash) t = Math.max(...near) + GAP_MS
    }
    out.set(slot, new Date(t))
    used.push(t)
  }
  return out
}

/** Schedule posts on every chosen channel. Channels that already have the post are left alone, so trying again never posts twice. */
export async function schedulePosts(ids: string[]): Promise<{ scheduled: number; failed: number }> {
  const { ids: chosen } = await settings()
  const channels = (await listChannels()).filter((c) => chosen.includes(c.id))
  if (!channels.length) throw new BufferError('Choose your Buffer channels first')

  const day = lagosDay()
  const posts = await prisma.socialPost.findMany({ where: { day }, orderBy: { slot: 'asc' } })
  const open = new Set((await prisma.opportunity.findMany({
    where: { id: { in: posts.map((p) => p.opportunityId) }, status: 'OPEN' }, select: { id: true },
  })).map((o) => o.id))
  const todo = posts.filter((p) => ids.includes(p.id) && !p.postedAt && open.has(p.opportunityId) &&
    (!p.scheduledFor || (p.buffer as Sent[]).some((s) => !s.postId)))
  if (!todo.length) throw new BufferError('These posts are already scheduled, posted or no longer open')

  const taken = posts.flatMap((p) => (p.scheduledFor ? [p.scheduledFor] : []))
  const fresh = plannedTimes(day, todo.filter((p) => !p.scheduledFor || p.scheduledFor.getTime() < Date.now() + SOON_MS).map((p) => p.slot), taken)
  let scheduled = 0, failed = 0
  for (const post of todo) {
    const r = await scheduleOne(post, channels, fresh.get(post.slot) ?? post.scheduledFor!)
    scheduled += r.scheduled
    failed += r.failed
  }
  return { scheduled, failed }
}

type Post = NonNullable<Awaited<ReturnType<typeof prisma.socialPost.findUnique>>>

/** TikTok takes no PNG pictures, so every network gets a JPEG. If the converter is missing, the PNG still suits the others. */
async function makePicture(post: Post) {
  const png = new Uint8Array(await (await postPicture(post)).arrayBuffer())
  try {
    const { default: sharp } = await import('sharp')
    return { bytes: new Uint8Array(await sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()), ext: 'jpg' }
  } catch (e) {
    console.error('[buffer] could not make a JPEG', e)
    return { bytes: png, ext: 'png' }
  }
}

async function scheduleOne(post: Post, channels: BufferChannel[], dueAt: Date) {
  const before = post.buffer as Sent[]
  const kept = before.filter((s) => s.postId)
  // The first person to press the button gets the job. updatedAt changes with every save, so a second press finds nothing.
  const claim = await prisma.socialPost.updateMany({
    where: { id: post.id, updatedAt: post.updatedAt, postedAt: null },
    data: { scheduledFor: dueAt, buffer: kept },
  })
  if (!claim.count) return { scheduled: 0, failed: 0 }

  const results = [...kept]
  const pictures = new Map<string, Promise<string>>() // one upload per Buffer organization
  let picture: Awaited<ReturnType<typeof makePicture>> | null = null
  let scheduled = 0, failed = 0
  for (const c of channels) {
    if (kept.some((s) => s.channelId === c.id)) continue
    const row: Sent = { channelId: c.id, service: c.service, name: c.name, postId: null, status: 'error', error: null }
    try {
      if (!c.ready) throw new BufferError('This channel is disconnected or locked in Buffer. Reconnect it there.')
      const text = post[NETWORKS[c.service].text]
      if (c.service === 'twitter' && xLength(text) > X_MAX) throw new BufferError(`The text is over ${X_MAX} characters. Shorten it and try again.`)
      picture ??= await makePicture(post)
      const file = picture
      if (!pictures.has(c.organizationId)) pictures.set(c.organizationId, uploadPicture(file.bytes, `xcel360-${post.day}-${post.slot + 1}.${file.ext}`, c.organizationId))
      const asset = await pictures.get(c.organizationId)!
      row.postId = await createPost(postInput(c, text, asset, `${post.kicker}: ${post.headline}. ${post.line}`, post.headline, dueAt))
      row.status = 'scheduled'
      scheduled++
    } catch (e) {
      if (!(e instanceof BufferError)) console.error('[buffer] schedule', post.id, e)
      row.error = reason(e)
      failed++
    }
    results.push(row)
    const saved = await prisma.socialPost.updateMany({ where: { id: post.id, scheduledFor: { not: null } }, data: { buffer: results } })
    if (!saved.count) { // someone cancelled while this was running
      if (row.postId) await deletePost(row.postId).catch((e) => console.error('[buffer] could not take back', row.postId, e))
      return { scheduled: 0, failed: 0 }
    }
  }
  // Nothing went through: free the post so it can be edited or swapped. The reasons stay on show.
  if (!results.some((r) => r.postId)) await prisma.socialPost.update({ where: { id: post.id }, data: { scheduledFor: null } })
  return { scheduled, failed }
}

/** Take a post back from Buffer. Anything already published stays published. */
export async function cancelPost(id: string): Promise<void> {
  const post = await prisma.socialPost.findUnique({ where: { id } })
  if (!post?.scheduledFor) return
  const rows = post.buffer as Sent[]
  const ids = rows.flatMap((s) => (s.postId ? [s.postId] : []))
  // Deleting a published post in Buffer leaves it on the network, so check first
  const now = ids.length ? await postStatuses(ids) : new Map()
  if (ids.some((x) => ['sent', 'sending'].includes(now.get(x)?.status ?? ''))) {
    lastCheck = 0
    await followUp()
    throw new BufferError('This post is already going out or published, so it can’t be cancelled')
  }
  const left: Sent[] = []
  for (const s of rows) {
    if (!s.postId || !now.has(s.postId)) continue // never taken, or already deleted in Buffer
    try { await deletePost(s.postId) } catch (e) { left.push({ ...s, error: reason(e) }) }
  }
  await prisma.socialPost.update({ where: { id }, data: left.length ? { buffer: left } : { scheduledFor: null, buffer: [] } })
  if (left.length) throw new BufferError(`Still scheduled on ${left.map((s) => NETWORKS[s.service].label).join(', ')}. Try again, or delete it in Buffer.`)
}

let lastCheck = 0
/** Ask Buffer about posts whose time has come. Never throws: the page must open even when Buffer is down. */
export async function followUp(): Promise<void> {
  if (!bufferConnected() || Date.now() - lastCheck < 60_000) return
  lastCheck = Date.now()
  try {
    const due = await prisma.socialPost.findMany({ where: { day: { gte: lagosDay(-1) }, scheduledFor: { lte: new Date() } } })
    const waiting = due.flatMap((p) => (p.buffer as Sent[]).filter((s) => s.postId && s.status === 'scheduled').map((s) => s.postId!))
    if (!waiting.length) return
    const now = await postStatuses(waiting)
    for (const p of due) {
      const rows = (p.buffer as Sent[]).map((s): Sent => {
        if (!s.postId || s.status !== 'scheduled') return s
        const b = now.get(s.postId)
        if (!b) return { ...s, status: 'error', error: 'This post was deleted in Buffer' }
        if (b.status === 'sent') return { ...s, status: 'sent', error: null }
        if (b.status === 'error') return { ...s, status: 'error', error: b.error?.message ?? 'The network did not accept the post' }
        return s
      })
      if (JSON.stringify(rows) === JSON.stringify(p.buffer)) continue
      const done = rows.every((s) => s.status === 'sent')
      await prisma.socialPost.updateMany({
        where: { id: p.id, updatedAt: p.updatedAt },
        data: { buffer: rows, ...(done && !p.postedAt ? { postedAt: p.scheduledFor, postedBy: 'Buffer' } : {}) },
      })
    }
  } catch (e) {
    console.error('[buffer] follow-up failed', e instanceof Error ? e.message : e)
  }
}

const RETRY_MS = 60_000
/**
 * Write today's posts and, when automatic posting is on, send them to Buffer. Only the run that wrote the
 * posts sends them, so a post staff cancelled never comes back by itself. Posts whose deadline was not seen
 * on the official page wait for a person.
 */
export async function runDay(retryMs = RETRY_MS): Promise<void> {
  const { started, posts } = await writeToday()
  if (!started || !posts || !bufferConnected() || !(await settings()).auto) return
  const ready = await prisma.socialPost.findMany({ where: { day: lagosDay(), confirmed: true, scheduledFor: null, postedAt: null }, select: { id: true } })
  if (!ready.length) return
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await schedulePosts(ready.map((p) => p.id))
      console.log('[buffer] automatic:', r.scheduled, 'scheduled,', r.failed, 'failed')
      return
    } catch (e) { // thrown only before anything is sent, so trying again can't post twice
      console.error('[buffer] automatic posting, attempt', attempt, reason(e))
      if (attempt === 3) return
      await new Promise((r) => setTimeout(r, retryMs))
    }
  }
}
