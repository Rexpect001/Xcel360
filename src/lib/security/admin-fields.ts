/**
 * The only fields staff forms may write. Request bodies used to go straight to Prisma, which
 * also accepts nested writes: an Editor could reach the User table through a listing's comments
 * and make themselves Admin. Anything not named here is dropped, and a value of the wrong type
 * is refused.
 */
export class FieldError extends Error {}

type Kind = 'text' | 'text?' | 'list' | 'bool' | 'date' | 'date?' | readonly string[]

const LISTING = {
  title: 'text', category: ['SCHOLARSHIP', 'JOB', 'INTERNSHIP'], fellowship: 'bool', programLevel: 'list', field: 'text', fieldTags: 'list',
  country: 'text', region: 'text?', hostOrg: 'text', fundingType: 'text', deadline: 'date?', eligibility: 'text', requiredDocs: 'list',
  applicationLink: 'text', status: ['OPEN', 'CLOSED'], featured: 'bool', description: 'text?', imageUrl: 'text?', pdfUrl: 'text?',
  jobType: 'text?', salary: 'text?', company: 'text?', remote: 'bool', experienceLevel: 'text?', skills: 'list',
} as const satisfies Record<string, Kind>

const EVENT = {
  title: 'text', description: 'text?', type: 'text', date: 'date', link: 'text?', host: 'text?', coverImage: 'text?', meetingDetails: 'text?', published: 'bool',
} as const satisfies Record<string, Kind>

type Value<K> = K extends 'text' ? string : K extends 'text?' ? string | null : K extends 'list' ? string[] : K extends 'bool' ? boolean
  : K extends 'date' ? Date : K extends 'date?' ? Date | null : K extends readonly (infer S)[] ? S : never
type Fields<S> = { -readonly [K in keyof S]?: Value<S[K]> }

function check(name: string, kind: Kind, v: unknown): unknown {
  const wrong = () => new FieldError(`"${name}" is not valid`)
  if (kind === 'text' || kind === 'text?') {
    if (typeof v === 'string' || (v === null && kind === 'text?')) return v
  } else if (kind === 'bool') {
    if (typeof v === 'boolean') return v
  } else if (kind === 'list') {
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v
  } else if (kind === 'date' || kind === 'date?') {
    if ((v === null || v === '') && kind === 'date?') return null
    if (typeof v === 'string' || v instanceof Date) {
      const d = new Date(v)
      if (!isNaN(d.getTime())) return d
    }
  } else if (typeof v === 'string' && kind.includes(v)) return v
  throw wrong()
}

function pick<S extends Record<string, Kind>>(spec: S, body: unknown): Fields<S> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new FieldError('Invalid request')
  const src = body as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [name, kind] of Object.entries(spec)) {
    if (Object.hasOwn(src, name) && src[name] !== undefined) out[name] = check(name, kind, src[name])
  }
  return out as Fields<S>
}

export const listingFields = (body: unknown) => pick(LISTING, body)
export const eventFields = (body: unknown) => pick(EVENT, body)
