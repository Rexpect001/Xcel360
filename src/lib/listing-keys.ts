/** Ways to tell that two listings are the same thing. */

export const linkKey = (link: string) => link.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[#?].*$/, '').replace(/\/+$/, '')

/** "Gates Cambridge Scholarship 2027/28" and "The Gates Cambridge Scholarships" are the same award. */
export const awardKey = (title: string) => title.toLowerCase().replace(/\b(the|scholarships?|fellowships?|programmes?|programs?|for|in|of|at)\b|[^a-z]+/g, '')
