import type { Profile } from '@prisma/client'
import type { OpportunityMatch } from '@/lib/matching'

/**
 * Job and internship matching. Scholarship matching asks "can and should this
 * student study here?"; this asks "is this the work they want, where they want
 * it, at their experience?". It returns the same shape as scoreOpportunity so
 * the recommender (and its self-training ranker) can rank jobs too. The `parts`
 * flags reuse the ranker's four match slots:
 *   level   -> job vs internship and experience fit
 *   country -> location or remote fit
 *   field   -> role fit
 *   course  -> skills or course-of-study fit
 */

export type JobProfile = (Partial<Pick<
  Profile,
  'jobSeeking' | 'jobRoles' | 'jobSkills' | 'jobLocations' | 'workMode' | 'workYears' | 'courseOfStudy' | 'department' | 'targetFields' | 'residenceCountry' | 'nationality'
>>) | null | undefined

export type MatchableJob = {
  title: string
  category?: string | null
  field: string
  fieldTags: string[]
  country: string
  featured: boolean
  deadline: Date | string | null
  eligibility?: string | null
  remote?: boolean | null
  jobType?: string | null
  experienceLevel?: string | null
  skills?: string[] | null
}

const STOPWORDS = new Set([
  'of', 'in', 'and', 'the', 'for', 'a', 'an', 'to', 'with', 'on', 'at', 'job', 'jobs', 'role', 'position',
  'officer', 'assistant', 'associate', 'intern', 'internship', 'graduate', 'trainee', 'senior', 'junior', 'lead', 'head',
])

function tokens(...values: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>()
  for (const v of values) {
    for (const t of (v ?? '').toLowerCase().split(/[^a-z0-9+#]+/)) {
      if (t.length > 1 && !STOPWORDS.has(t)) out.add(t)
    }
  }
  return out
}

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0
  a.forEach((t) => { if (b.has(t)) n++ })
  return n
}

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().trim()
const GLOBAL = new Set(['global', 'worldwide', 'international', 'multiple', 'multiple countries', 'anywhere'])

/** True when the profile says what work they want (enough to rank jobs). */
export function hasJobPreferences(p: JobProfile): boolean {
  return !!p && ((p.jobRoles?.length ?? 0) > 0 || (p.jobSkills?.length ?? 0) > 0 || !!p.jobSeeking)
}

/** Which categories a profile wants to see. Not set: both. */
export function wantedJobCategories(p: JobProfile): ('JOB' | 'INTERNSHIP')[] {
  switch (p?.jobSeeking) {
    case 'JOB': return ['JOB']
    case 'INTERNSHIP': return ['INTERNSHIP']
    case 'NOT_LOOKING': return []
    default: return ['JOB', 'INTERNSHIP']
  }
}

/** Experience a posting expects, in years (rough, from the admin's level labels). */
function expectedYears(level: string | null | undefined): [number, number] | null {
  const l = norm(level)
  if (!l) return null
  if (l.includes('intern')) return [0, 1]
  if (l.includes('entry') || l.includes('junior') || l.includes('graduate')) return [0, 2]
  if (l.includes('mid')) return [2, 6]
  if (l.includes('senior') || l.includes('lead')) return [5, 60]
  return null
}

export function scoreJob(job: MatchableJob, profile: JobProfile): OpportunityMatch {
  const parts = { level: false, country: false, field: false, course: false }
  if (!profile) return { score: job.featured ? 18 : 10, reasons: ['New on Xcel360'], parts, eligible: true }

  let score = 0
  const reasons: string[] = []
  const jobText = tokens(job.title, job.field, ...(job.fieldTags ?? []))
  const jobSkills = tokens(...(job.skills ?? []), job.title, job.field, ...(job.fieldTags ?? []), (job.eligibility ?? '').slice(0, 600))

  // 1. Role wanted (strongest signal)
  const roles = profile.jobRoles ?? []
  if (roles.length) {
    const best = Math.max(0, ...roles.map((r) => {
      const rt = tokens(r)
      return rt.size ? overlap(rt, jobText) / rt.size : 0
    }))
    if (best > 0) {
      score += best >= 0.99 ? 35 : 22
      parts.field = true
      reasons.push('Role you want')
    }
  } else if ((profile.targetFields?.length ?? 0) > 0) {
    // No roles yet: fall back to the scholarship fields they picked
    const ft = tokens(...(profile.targetFields ?? []))
    if (overlap(ft, jobText) > 0) {
      score += 15
      parts.field = true
      reasons.push('Your field')
    }
  }

  // 2. Skills, then course of study
  const skillHits = overlap(tokens(...(profile.jobSkills ?? [])), jobSkills)
  if (skillHits > 0) {
    score += Math.min(25, 10 + skillHits * 5)
    parts.course = true
    reasons.push(skillHits === 1 ? 'Uses a skill you have' : `${skillHits} of your skills`)
  } else if (overlap(tokens(profile.courseOfStudy, profile.department), jobText) > 0) {
    score += 12
    parts.course = true
    reasons.push('Fits your course')
  }

  // 3. Location / remote
  const locs = (profile.jobLocations ?? []).map(norm)
  const wantsRemote = profile.workMode === 'REMOTE' || locs.includes('remote')
  const isRemote = !!job.remote || /remote/i.test(job.jobType ?? '')
  const country = norm(job.country)
  const home = [norm(profile.residenceCountry), norm(profile.nationality)].filter(Boolean)
  if (isRemote && (wantsRemote || profile.workMode === 'ANY' || !profile.workMode)) {
    score += wantsRemote ? 20 : 12
    parts.country = true
    reasons.push('Remote')
  } else if (profile.workMode === 'REMOTE' && !isRemote) {
    score -= 10
  } else if (locs.length && locs.includes(country)) {
    score += 20
    parts.country = true
    reasons.push(job.country)
  } else if (!locs.length && home.includes(country)) {
    score += 15
    parts.country = true
    reasons.push(`In ${job.country}`)
  } else if (GLOBAL.has(country)) {
    score += 8
  }

  // 4. Job vs internship, and experience
  const wanted = wantedJobCategories(profile)
  if (job.category && wanted.includes(job.category as 'JOB' | 'INTERNSHIP') && wanted.length === 1) {
    score += 8
    parts.level = true
  }
  const range = expectedYears(job.experienceLevel)
  if (range && profile.workYears != null) {
    if (profile.workYears >= range[0] && profile.workYears <= range[1]) {
      score += 10
      parts.level = true
      reasons.push(`${job.experienceLevel}`)
    } else if (profile.workYears < range[0]) {
      score -= Math.min(15, (range[0] - profile.workYears) * 5) // under-experienced: rank lower, don't hide
    }
  }

  if (job.featured) score += 4
  const deadline = job.deadline ? new Date(job.deadline).getTime() : 0
  if (deadline > Date.now()) score += 3

  return {
    score: Math.max(0, Math.min(score, 100)),
    reasons: reasons.length ? reasons.slice(0, 3) : ['Worth a look'],
    parts,
    eligible: true,
  }
}
