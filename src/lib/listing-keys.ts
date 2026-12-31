/** Ways to tell that two listings are the same thing. */

export const linkKey = (link: string) => link.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[#?].*$/, '').replace(/\/+$/, '')

/**
 * "Gates Cambridge Scholarship 2027/28" and "The Gates Cambridge Scholarships" are the same award.
 * Works in every alphabet. Too short to mean anything ("PhD"): use sameAward to compare.
 */
export const awardKey = (title: string) => title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/\b(the|scholarships?|fellowships?|programmes?|programs?|for|in|of|at)\b|[^\p{L}]+/gu, '')

const plain = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
/** Keeps the ?part: "apply?job=1" and "apply?job=2" are two jobs. */
const exactLink = (s: string | null | undefined) => plain(s).replace(/^https?:\/\/(www\.)?/, '').replace(/#.*$/, '').replace(/\/+$/, '')

/**
 * Drop listings that were posted twice, keeping the first. The same title is not enough: "Graduate
 * Trainee" at two companies is two jobs. It must also have the same host and country, or the same link.
 */
export function uniqueListings<T extends { title: string; hostOrg: string; country: string; applicationLink?: string | null }>(list: T[]): T[] {
  const seen = new Set<string>()
  return list.filter((o) => {
    const title = plain(o.title), link = exactLink(o.applicationLink)
    const keys = [`h|${title}|${plain(o.hostOrg)}|${plain(o.country)}`, ...(link ? [`l|${title}|${link}`] : [])]
    const twice = keys.some((k) => seen.has(k))
    keys.forEach((k) => seen.add(k))
    return !twice
  })
}
