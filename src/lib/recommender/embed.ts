/**
 * Phase 3: text -> vector, so "Mechanical Engineering" can match "Energy Systems"
 * and "Microbiology" can match "Public Health".
 *
 * Runs in-process (no external service, no cost per request): words are stemmed,
 * expanded with the broader concepts they belong to, and hashed into a fixed-size
 * vector. Cosine similarity between two vectors measures how much they share.
 */

export const DIM = 512
export type Vec = Float32Array

const STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'you', 'your', 'will', 'must', 'have', 'has', 'all',
  'any', 'who', 'can', 'not', 'their', 'they', 'our', 'its', 'per', 'into', 'also', 'more', 'other', 'such', 'than',
  'scholarship', 'scholarships', 'program', 'programme', 'programs', 'apply', 'applicants', 'applicant', 'application',
  'applications', 'student', 'students', 'study', 'studies', 'university', 'universities', 'open', 'eligible',
  'eligibility', 'candidates', 'candidate', 'year', 'years', 'degree', 'degrees', 'award', 'awards', 'funding', 'funded',
  'fully', 'partial', 'deadline', 'international', 'must', 'should', 'may', 'been', 'being', 'were', 'was', 'which',
  'what', 'when', 'where', 'how', 'about', 'over', 'under', 'only', 'each', 'both', 'between', 'within', 'least',
])

/**
 * Words -> broader concepts. Both sides of a comparison get the same expansion,
 * so a course and a listing meet on the concept even when their words differ.
 */
const CONCEPTS: Record<string, string[]> = {
  // Engineering
  mechanical: ['engineering', 'energy'], electrical: ['engineering', 'energy', 'electronics'], electronic: ['engineering', 'electronics'],
  civil: ['engineering', 'infrastructure'], chemical: ['engineering', 'chemistry'], petroleum: ['engineering', 'energy', 'oilgas'],
  gas: ['energy', 'oilgas'], oil: ['energy', 'oilgas'], mining: ['engineering', 'geoscience'], aerospace: ['engineering'],
  aeronautical: ['engineering'], biomedical: ['engineering', 'health'], structural: ['engineering', 'infrastructure'],
  renewable: ['energy', 'environment'], solar: ['energy', 'environment'], power: ['energy'], energy: ['energy'],
  engineering: ['engineering', 'stem'], engineer: ['engineering', 'stem'], technology: ['stem', 'computing'],
  // Computing
  computer: ['computing', 'stem'], computing: ['computing', 'stem'], software: ['computing'], data: ['computing', 'datasci'],
  artificial: ['computing', 'datasci'], intelligence: ['datasci'], machine: ['computing', 'datasci'], cyber: ['computing'],
  cybersecurity: ['computing'], information: ['computing'], ict: ['computing'], statistic: ['datasci', 'math'],
  mathematic: ['math', 'stem'], math: ['math', 'stem'], physic: ['physics', 'stem'], chemistry: ['chemistry', 'stem'],
  // Life sciences & health
  biology: ['lifesci', 'stem'], biological: ['lifesci'], microbiology: ['lifesci', 'health'], biochemistry: ['lifesci', 'chemistry'],
  biotechnology: ['lifesci', 'stem'], genetic: ['lifesci'], medicine: ['health'], medical: ['health'], nursing: ['health'],
  pharmacy: ['health', 'chemistry'], pharmaceutical: ['health'], public: ['policy'], health: ['health'], epidemiology: ['health', 'datasci'],
  dentistry: ['health'], anatomy: ['health', 'lifesci'], physiology: ['health', 'lifesci'], nutrition: ['health', 'agriculture'],
  veterinary: ['health', 'agriculture'], laboratory: ['lifesci', 'health'], clinical: ['health'],
  // Agriculture & environment
  agriculture: ['agriculture'], agricultural: ['agriculture'], agronomy: ['agriculture'], food: ['agriculture'], crop: ['agriculture'],
  animal: ['agriculture', 'lifesci'], fishery: ['agriculture'], forestry: ['environment', 'agriculture'], environmental: ['environment'],
  environment: ['environment'], climate: ['environment'], geography: ['environment', 'social'], geology: ['geoscience'],
  water: ['environment', 'infrastructure'], sustainability: ['environment'], sustainable: ['environment'],
  // Business & economics
  business: ['business'], management: ['business'], accounting: ['business', 'finance'], finance: ['finance', 'business'],
  banking: ['finance'], economic: ['economics', 'social'], economics: ['economics', 'social'], marketing: ['business'],
  entrepreneurship: ['business'], mba: ['business'], insurance: ['finance'], actuarial: ['finance', 'math'],
  // Social sciences, law, policy
  law: ['law'], legal: ['law'], political: ['policy', 'social'], politic: ['policy', 'social'], policy: ['policy'],
  governance: ['policy'], international: ['policy'], relation: ['policy'], diplomacy: ['policy'], development: ['policy', 'social'],
  sociology: ['social'], psychology: ['social', 'health'], social: ['social'], anthropology: ['social'], criminology: ['social', 'law'],
  journalism: ['media'], communication: ['media'], mass: ['media'], media: ['media'],
  // Education, humanities, arts
  education: ['education'], teaching: ['education'], english: ['humanities'], literature: ['humanities'], history: ['humanities'],
  philosophy: ['humanities'], language: ['humanities'], linguistic: ['humanities'], religion: ['humanities'], theology: ['humanities'],
  art: ['arts'], music: ['arts'], theatre: ['arts'], design: ['arts'], architecture: ['arts', 'engineering', 'infrastructure'],
  // Levels
  masters: ['lvl_masters'], master: ['lvl_masters'], msc: ['lvl_masters'], phd: ['lvl_phd'], doctoral: ['lvl_phd'],
  doctorate: ['lvl_phd'], undergraduate: ['lvl_ug'], bachelor: ['lvl_ug'], postdoctoral: ['lvl_postdoc'], postdoc: ['lvl_postdoc'],
}

/** Crude English stemmer: enough to join "engineers/engineering", "economics/economic". */
function stem(w: string): string {
  if (w.length <= 4) return w
  for (const suf of ['ational', 'ations', 'ation', 'ings', 'ing', 'ies', 'ers', 'ics', 'ical', 'ed', 'es', 's']) {
    if (w.endsWith(suf) && w.length - suf.length >= 4) {
      const base = w.slice(0, -suf.length)
      return suf === 'ies' ? base + 'y' : suf === 'ics' || suf === 'ical' ? base + 'ic' : base
    }
  }
  return w
}

function conceptsFor(word: string, stemmed: string): string[] {
  return CONCEPTS[word] ?? CONCEPTS[stemmed] ?? CONCEPTS[stemmed.replace(/ic$/, 'ics')] ?? CONCEPTS[stemmed.replace(/ic$/, 'y')] ?? []
}

/** FNV-1a, 32-bit. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function add(v: Vec, feature: string, weight: number) {
  const h = hash(feature)
  v[h % DIM] += (h & 0x80000000 ? -1 : 1) * weight // signed hashing keeps collisions from piling up
}

/** Turn text into a unit vector. Empty text gives a zero vector (similarity 0 with everything). */
export function embed(text: string): Vec {
  const v = new Float32Array(DIM)
  const words = text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w))
  if (!words.length) return v
  const counts = new Map<string, number>()
  const bump = (k: string, n = 1) => counts.set(k, (counts.get(k) ?? 0) + n)
  let prev: string | null = null
  for (const w of words) {
    const s = stem(w)
    bump(`w:${s}`)
    for (const c of conceptsFor(w, s)) bump(`c:${c}`, 0.8)
    if (prev) bump(`b:${prev}_${s}`, 0.6)
    prev = s
  }
  counts.forEach((n, k) => add(v, k, 1 + Math.log(n))) // sublinear: repeating a word helps less each time
  return normalize(v)
}

export function normalize(v: Vec): Vec {
  let n = 0
  for (let i = 0; i < v.length; i++) n += v[i] * v[i]
  n = Math.sqrt(n)
  if (n > 0) for (let i = 0; i < v.length; i++) v[i] /= n
  return v
}

export function cosine(a: Vec | null | undefined, b: Vec | null | undefined): number {
  if (!a || !b) return 0
  let s = 0
  for (let i = 0; i < DIM; i++) s += a[i] * b[i]
  return s
}

/** Weighted sum of vectors, normalised. Returns null when nothing has weight. */
export function blend(items: { v: Vec; w: number }[]): Vec | null {
  if (!items.length) return null
  const out = new Float32Array(DIM)
  let any = false
  for (const { v, w } of items) {
    if (!w) continue
    any = true
    for (let i = 0; i < DIM; i++) out[i] += v[i] * w
  }
  return any ? normalize(out) : null
}

// ─── Listing vectors, cached per process ─────────────────────────────────────

type ListingText = { id: string; title: string; field?: string | null; fieldTags?: string[] | null; programLevel?: string[] | null; eligibility?: string | null; country?: string | null; hostOrg?: string | null }

const cache = new Map<string, { key: string; v: Vec }>()

/** The listing's vector. Title and field count most; eligibility text adds detail. */
export function listingVector(o: ListingText): Vec {
  const text = [
    o.title, o.title, o.field ?? '', (o.fieldTags ?? []).join(' '), (o.fieldTags ?? []).join(' '),
    (o.programLevel ?? []).join(' '), (o.eligibility ?? '').slice(0, 1500),
  ].join(' ')
  const key = `${text.length}:${hash(text)}`
  const hit = cache.get(o.id)
  if (hit && hit.key === key) return hit.v
  const v = embed(text)
  if (cache.size > 5000) cache.clear()
  cache.set(o.id, { key, v })
  return v
}

/** The student's stated interests as one vector. */
export function profileVector(p: {
  courseOfStudy?: string | null; department?: string | null; targetFields?: string[] | null; level?: string | null
  researchInterests?: string[] | null; degree?: string | null
} | null | undefined): Vec | null {
  if (!p) return null
  const text = [
    p.courseOfStudy ?? '', p.courseOfStudy ?? '', p.department ?? '', (p.targetFields ?? []).join(' '),
    (p.researchInterests ?? []).join(' '), (p.researchInterests ?? []).join(' '), p.level ?? '',
  ].join(' ').trim()
  return text ? embed(text) : null
}
