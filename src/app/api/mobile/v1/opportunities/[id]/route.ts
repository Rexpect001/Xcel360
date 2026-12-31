export const dynamic = 'force-dynamic'
import prisma from '@/lib/prisma'
import { fail, ok, optionalUser, preflight } from '@/lib/mobile/http'
import { applyHref } from '@/lib/apply-link'
import { isClosed, monogram } from '@/lib/opportunity-display'
import { topicsForListing } from '@/lib/scholarship-topics'
import { SITE_URL } from '@/lib/seo/structured-data'
import { liveListings, toCard } from '@/lib/mobile/listings'
import { similarListings } from '@/lib/recommender/similar'

export const OPTIONS = preflight

const WEB_PATH = { SCHOLARSHIP: 'opportunities', JOB: 'jobs', INTERNSHIP: 'internships' } as const

/** GET one listing in full. Public; with a token it also says whether the student saved it. */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  if (!/^[a-z0-9]{10,40}$/i.test(params.id)) return fail('Not found.', 404)
  const o = await prisma.opportunity.findUnique({
    where: { id: params.id },
    select: {
      id: true, title: true, hostOrg: true, company: true, category: true, country: true, region: true,
      programLevel: true, field: true, fieldTags: true, fundingType: true, deadline: true, eligibility: true,
      description: true, requiredDocs: true, applicationLink: true, status: true, featured: true, imageUrl: true,
      jobType: true, salary: true, remote: true, experienceLevel: true, skills: true, createdAt: true,
    },
  })
  if (!o) return fail('This opportunity is no longer listed.', 404)

  const { user, retry } = await optionalUser(req)
  if (retry) return retry
  const [saved, profile, live] = await Promise.all([
    user ? prisma.savedOpportunity.findUnique({ where: { userId_opportunityId: { userId: user.id, opportunityId: o.id } }, select: { id: true } }).then(Boolean) : false,
    user ? prisma.profile.findUnique({ where: { userId: user.id }, select: { nationality: true, birthYear: true, degreeClass: true, cgpa: true, cgpaScale: true, workYears: true, gender: true, graduationYear: true } }) : null,
    liveListings(o.category),
  ])
  // "Similar scholarships": what it's about + what students who liked it also liked
  const similar = await similarListings(o, live, { limit: 6, profile }).catch(() => [])

  const org = o.company || o.hostOrg
  return ok({
    ...o,
    org,
    monogram: monogram(org),
    deadline: o.deadline?.toISOString() ?? null,
    createdAt: o.createdAt.toISOString(),
    imageUrl: o.imageUrl?.includes('/api/og') ? null : o.imageUrl,
    closed: isClosed(o),
    // Installed apps open this as it is, so an email address goes out as mailto:
    applicationLink: applyHref(o.applicationLink) ?? '',
    saved,
    webUrl: `${SITE_URL}/${WEB_PATH[o.category]}/${o.id}`,
    similar: similar.map(toCard),
    topics: o.category === 'SCHOLARSHIP' ? topicsForListing(o).slice(0, 4).map((t) => ({ slug: t.slug, label: t.h1 })) : [],
  })
}
