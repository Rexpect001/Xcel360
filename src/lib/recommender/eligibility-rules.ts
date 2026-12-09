import { nationalityAllowed } from './countries'

// Pure rules only: this file is imported by browser code (profile page via lib/matching).
// Keep Prisma and the AI SDK out of it; the AI parser lives in ./eligibility.

/**
 * Phase 2: hard eligibility.
 *
 * A scholarship a student cannot apply for is a bad suggestion however well it
 * matches their field, so these checks remove listings before ranking.
 * Only clear conflicts block: when either side is missing, the result is "unknown".
 */

export type EligibilityProfile = {
  nationality?: string | null
  birthYear?: number | null
  degreeClass?: string | null
  cgpa?: number | null
  cgpaScale?: number | null
  workYears?: number | null
  gender?: string | null
  graduationYear?: number | null
}

export type EligibilityListing = {
  eligibleNationalities?: string[] | null
  minAge?: number | null
  maxAge?: number | null
  minDegreeClass?: string | null
  minWorkYears?: number | null
  maxYearsSinceGraduation?: number | null
  genderOnly?: string | null
  deadline?: Date | string | null
  eligibilityParsedAt?: Date | string | null
}

export interface EligibilityResult {
  status: 'eligible' | 'ineligible' | 'unknown'
  /** Why the student can't apply, in plain words. */
  blockers: string[]
}

const CLASS_RANK: Record<string, number> = { FIRST: 4, SECOND_UPPER: 3, SECOND_LOWER: 2, THIRD: 1, PASS: 0 }
export const DEGREE_CLASS_LABEL: Record<string, string> = {
  FIRST: 'First Class', SECOND_UPPER: 'Second Class Upper (2:1)', SECOND_LOWER: 'Second Class Lower (2:2)', THIRD: 'Third Class', PASS: 'Pass',
}

/** CGPA on any scale -> degree class (Nigerian 5-point bands, scaled). */
export function classFromCgpa(cgpa?: number | null, scale?: number | null): string | null {
  if (cgpa == null || !scale || scale <= 0) return null
  const r = cgpa / scale
  if (r >= 0.9) return 'FIRST'
  if (r >= 0.7) return 'SECOND_UPPER'
  if (r >= 0.48) return 'SECOND_LOWER'
  if (r >= 0.3) return 'THIRD'
  return 'PASS'
}

export function checkEligibility(p: EligibilityProfile | null | undefined, o: EligibilityListing): EligibilityResult {
  if (!p || !o.eligibilityParsedAt) return { status: 'unknown', blockers: [] }
  const blockers: string[] = []
  let checked = 0

  const nat = nationalityAllowed(p.nationality, o.eligibleNationalities)
  if (nat !== null) {
    checked++
    if (!nat) blockers.push(`Not open to citizens of ${p.nationality}`)
  }

  if (p.birthYear && (o.minAge || o.maxAge)) {
    checked++
    const ref = o.deadline ? new Date(o.deadline) : new Date()
    const age = ref.getFullYear() - p.birthYear // may be a year high before the birthday; give the benefit of the doubt
    if (o.maxAge && age - 1 > o.maxAge) blockers.push(`Age limit ${o.maxAge}`)
    if (o.minAge && age < o.minAge) blockers.push(`Minimum age ${o.minAge}`)
  }

  const cls = p.degreeClass ?? classFromCgpa(p.cgpa, p.cgpaScale)
  if (cls && o.minDegreeClass && CLASS_RANK[o.minDegreeClass] !== undefined && CLASS_RANK[cls] !== undefined) {
    checked++
    if (CLASS_RANK[cls] < CLASS_RANK[o.minDegreeClass]) blockers.push(`Needs at least ${DEGREE_CLASS_LABEL[o.minDegreeClass]}`)
  }

  if (p.workYears != null && o.minWorkYears) {
    checked++
    if (p.workYears < o.minWorkYears) blockers.push(`Needs ${o.minWorkYears}+ years of work experience`)
  }

  if (o.genderOnly === 'FEMALE' && p.gender) {
    checked++
    if (p.gender === 'MALE') blockers.push('For women only')
  }

  if (p.graduationYear && o.maxYearsSinceGraduation) {
    checked++
    if (new Date().getFullYear() - p.graduationYear > o.maxYearsSinceGraduation) {
      blockers.push(`For graduates of the last ${o.maxYearsSinceGraduation} years`)
    }
  }

  if (blockers.length) return { status: 'ineligible', blockers }
  return { status: checked > 0 ? 'eligible' : 'unknown', blockers: [] }
}
