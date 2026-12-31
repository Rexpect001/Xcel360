/** Talks to Buffer (developers.buffer.com), which publishes our posts on the social networks. */

const API = 'https://api.buffer.com'
const UPLOADS = 'https://uploads.buffer.com/uploads'
const TIMEOUT_MS = 20_000
const TIKTOK_TITLE = 90

/** The networks we write for, and which of our texts each one gets. Threads allows 500 characters, so it gets the short X text. */
export const NETWORKS = {
  instagram: { label: 'Instagram', text: 'instagram' },
  facebook: { label: 'Facebook', text: 'instagram' },
  twitter: { label: 'X', text: 'x' },
  linkedin: { label: 'LinkedIn', text: 'linkedin' },
  tiktok: { label: 'TikTok', text: 'instagram' },
  threads: { label: 'Threads', text: 'x' },
} as const
export type Network = keyof typeof NETWORKS

export type BufferChannel = { id: string; name: string; service: Network; type: string; organizationId: string; ready: boolean }
/** One post on one channel. No postId means Buffer did not take it, and error says why. */
export type Sent = {
  channelId: string; service: Network; name: string; postId: string | null
  status: 'scheduled' | 'sent' | 'error'; error: string | null
  /** Buffer may have taken it without telling us, so only a person may try again. */
  unsure?: boolean
}

/** A problem worth showing to staff as it is written. */
export class BufferError extends Error {}
/** We don't know whether Buffer did what we asked. */
export class NoAnswer extends BufferError {}
class NotInBuffer extends BufferError {}

export const bufferConnected = () => !!process.env.BUFFER_API_KEY

async function call(url: string, init: RequestInit): Promise<Response> {
  const key = process.env.BUFFER_API_KEY
  if (!key) throw new BufferError('Buffer is not connected yet')
  let res: Response
  try {
    res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    throw new NoAnswer('Buffer did not answer. Look in Buffer before you try again, in case the post went through.')
  }
  if (res.status === 401) throw new BufferError('Buffer did not accept the API key. Create a new one in Buffer.')
  if (res.status === 403) throw new BufferError('The Buffer API key is missing a permission. Create a new one with access to posts, account and assets.')
  if (res.status === 429) throw new BufferError('Buffer’s limit has been reached. Try again later.')
  return res
}

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await call(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) })
  const body = await res.json().catch(() => null) as { data?: T; errors?: { message: string; extensions?: { code?: string } }[] } | null
  if (body?.errors?.length || !body?.data) {
    console.error('[buffer]', res.status, JSON.stringify(body?.errors ?? null)?.slice(0, 500))
    const code = body?.errors?.[0]?.extensions?.code
    if (code === 'UNAUTHORIZED' || code === 'FORBIDDEN') throw new BufferError('Buffer did not accept the API key. Create a new one with access to posts, account and assets.')
    if (code === 'NOT_FOUND') throw new NotInBuffer('Buffer could not find this post')
    if (!body?.errors?.length) throw new NoAnswer('Buffer had a problem. Look in Buffer before you try again, in case the post went through.')
    throw new BufferError(body.errors[0].message)
  }
  return body.data
}

export const QUERIES = {
  organizations: `query { account { organizations { id } } }`,
  channels: `query($id: OrganizationId!) { channels(input: { organizationId: $id }) { id name displayName service type organizationId isDisconnected isLocked } }`,
  create: `mutation($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id } } ... on MutationError { message } } }`,
  remove: `mutation($id: PostId!) { deletePost(input: { id: $id }) { __typename ... on DeletePostSuccess { id } ... on MutationError { message } } }`,
  statuses: (n: number) => `query(${Array.from({ length: n }, (_, i) => `$p${i}: PostId!`).join(', ')}) { ${Array.from({ length: n }, (_, i) => `p${i}: post(input: { id: $p${i} }) { id status error { message } }`).join(' ')} }`,
}

/** Every channel in the Buffer account that we write for. */
export async function listChannels(): Promise<BufferChannel[]> {
  const { account } = await gql<{ account: { organizations: { id: string }[] } }>(QUERIES.organizations)
  type Row = { id: string; name: string; displayName: string | null; service: string; type: string; organizationId: string; isDisconnected: boolean; isLocked: boolean }
  const lists = await Promise.all(account.organizations.map((o) => gql<{ channels: Row[] }>(QUERIES.channels, { id: o.id })))
  return lists.flatMap((l) => l.channels).filter((c) => c.service in NETWORKS).map((c) => ({
    id: c.id, name: c.displayName || c.name, service: c.service as Network, type: c.type, organizationId: c.organizationId,
    ready: !c.isDisconnected && !c.isLocked,
  }))
}

/** Personal Instagram accounts and Facebook groups can't be posted to directly: Buffer sends a phone reminder instead. */
export const remindsOnly = (c: Pick<BufferChannel, 'service' | 'type'>) =>
  (c.service === 'instagram' && c.type === 'profile') || (c.service === 'facebook' && c.type === 'group')

/** Put a picture on Buffer and return its id. */
export async function uploadPicture(picture: Uint8Array<ArrayBuffer>, filename: string, organizationId: string): Promise<string> {
  const b64 = (s: string) => Buffer.from(s).toString('base64')
  const res = await call(UPLOADS, {
    method: 'POST', body: picture,
    headers: {
      'Tus-Resumable': '1.0.0', 'Content-Type': 'application/offset+octet-stream', 'Upload-Length': String(picture.byteLength),
      'Upload-Metadata': `filename ${b64(filename)},organizationId ${b64(organizationId)}`,
    },
  })
  const body = await res.json().catch(() => null) as { id?: string } | null
  if (!res.ok || !body?.id) {
    console.error('[buffer] upload', res.status, JSON.stringify(body)?.slice(0, 300))
    throw new BufferError('Buffer could not take the picture. Try again.')
  }
  return body.id
}

export function postInput(channel: BufferChannel, text: string, assetId: string, altText: string, title: string, dueAt: Date) {
  return {
    channelId: channel.id, text, mode: 'customScheduled', dueAt: dueAt.toISOString(),
    schedulingType: remindsOnly(channel) ? 'notification' : 'automatic',
    assets: [{ image: { id: assetId, metadata: { altText } } }],
    ...(channel.service === 'instagram' ? { metadata: { instagram: { type: 'post', shouldShareToFeed: true } } } : {}),
    ...(channel.service === 'tiktok' ? { metadata: { tiktok: { title: title.slice(0, TIKTOK_TITLE) } } } : {}),
    ...(channel.service === 'facebook' ? { metadata: { facebook: { type: 'post' } } } : {}),
  }
}

/** Schedule one post on one channel and return its Buffer id. */
export async function createPost(input: ReturnType<typeof postInput>): Promise<string> {
  const { createPost: r } = await gql<{ createPost: { post?: { id: string }; message?: string } }>(QUERIES.create, { input })
  if (!r.post) throw new BufferError(r.message ?? 'Buffer did not accept the post')
  return r.post.id
}

export async function deletePost(id: string): Promise<void> {
  const { deletePost: r } = await gql<{ deletePost: { id?: string; message?: string } }>(QUERIES.remove, { id })
  if (!r.id) throw new BufferError(r.message ?? 'Buffer could not cancel the post')
}

type Status = { id: string; status: string; error: { message: string } | null }
/** Where each post stands in Buffer. A post that someone deleted there is missing from the result. */
export async function postStatuses(ids: string[]): Promise<Map<string, Status>> {
  const ask = async (some: string[]) => Object.values(await gql<Record<string, Status | null>>(
    QUERIES.statuses(some.length), Object.fromEntries(some.map((id, i) => [`p${i}`, id]))))
  let found: (Status | null)[]
  try {
    found = await ask(ids)
  } catch (e) {
    if (!(e instanceof NotInBuffer)) throw e
    // One missing post fails the whole question, so ask about each on its own
    found = (await Promise.all(ids.map((id) => ask([id]).catch((x) => { if (x instanceof NotInBuffer) return []; throw x })))).flat()
  }
  return new Map(found.flatMap((p) => (p ? [[p.id, p] as const] : [])))
}
