// ISR: rendered on first visit, then served from cache for up to 5 minutes (see src/lib/isr.ts)
export const revalidate = 300
// Nothing is prerendered at build (no database there); each page is rendered
// on its first visit and then cached like the listing pages.
export function generateStaticParams() {
  return []
}
import type { Metadata } from 'next'
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import prisma from '@/lib/prisma'

// One query shared by generateMetadata and the page. A database error is thrown
// (not turned into a 404) so the error page is never written to the ISR cache.
const getOpportunity = cache((id: string) => prisma.opportunity.findUnique({ where: { id } }))
import { deadlineInfo, isClosed } from '@/lib/opportunity-display'
import Badge from '@/components/ui/Badge'
import ShareButtons from '@/components/ui/ShareButtons'
import { Calendar, MapPin, BookOpen, FileText, CheckCircle, Briefcase, DollarSign, Wifi, Star } from 'lucide-react'
import Link from 'next/link'
import ApplyButton from '@/components/ui/ApplyButton'
import ApplyByEmail from '@/components/opportunities/ApplyByEmail'
import TrackView from '@/components/opportunities/TrackView'
import CommentsSection from '@/components/opportunities/CommentsSection'
import TailorApplication from '@/components/opportunities/TailorApplication'
import SaveButton from '@/components/ui/SaveButton'
import GuestPrompt from '@/components/opportunities/GuestPrompt'
import GoogleAd from '@/components/ads/GoogleAd'
import { isLowValueListing } from '@/lib/thin-content'
import JsonLd from '@/components/seo/JsonLd'
import { breadcrumbLd, jobPostingLd, metaDescription } from '@/lib/seo/structured-data'

const BASE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params
  const job = await getOpportunity(params.id).catch(() => null)
  if (!job) return { title: 'Job Not Found' }
  const imageUrl = job.imageUrl?.includes('/api/og') ? null : job.imageUrl
  const description = metaDescription(job.description) || `${job.jobType ?? 'Job'} at ${job.company ?? job.hostOrg} in ${job.country}.`
  return {
    title: job.title,
    description,
    keywords: [job.title, job.company ?? job.hostOrg, job.country, job.field, ...job.skills, 'jobs Africa'].filter(Boolean),
    alternates: { canonical: `/jobs/${job.id}` },
    // Thin or expired listing: keep it out of search (and ads off below)
    ...(isLowValueListing(job) ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: job.title, description, url: `${BASE}/jobs/${job.id}`, type: 'article',
      // Use the stored static card if one exists; skip the auto-generated OG
      // renderer otherwise rather than hitting it on every social unfurl.
      images: imageUrl ? [{ url: imageUrl, width: 1200, height: 630, alt: job.title }] : [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: job.title,
      description,
      images: [imageUrl ?? DEFAULT_OG_IMAGE.url],
    },
  }
}

export default async function JobDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const job = await getOpportunity(params.id)
  if (!job || job.category === 'SCHOLARSHIP') notFound()

  const closed = isClosed(job)
  const deadline = deadlineInfo(job.deadline)
  const days = deadline.days ?? 999
  const pageUrl = `${BASE}/jobs/${job.id}`
  const posting = jobPostingLd(job, `/jobs/${job.id}`)

  return (
    <div className="min-h-screen bg-gray-50 pt-20">
      <JsonLd data={[breadcrumbLd([{ name: 'Jobs', path: '/jobs' }, { name: job.title, path: `/jobs/${job.id}` }]), ...(posting ? [posting] : [])]} />
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-4xl mx-auto px-4 py-10">
          <div className="flex flex-wrap gap-2 mb-4">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-emerald-100 text-emerald-700">
              <Briefcase className="h-3.5 w-3.5 mr-1.5" />{job.jobType ?? 'Job'}
            </span>
            {job.remote && (
              <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-700">
                <Wifi className="h-3.5 w-3.5 mr-1.5" />Remote
              </span>
            )}
            {job.experienceLevel && <Badge variant="blue">{job.experienceLevel}</Badge>}
            <Badge variant="gray">{job.field}</Badge>
          </div>

          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">{job.title}</h1>
          <p className="text-lg text-gray-600 mb-1">{job.company ?? job.hostOrg}</p>
          {job.salary && (
            <p className="text-emerald-600 font-semibold mb-4 flex items-center gap-1">
              <DollarSign className="h-4 w-4" />{job.salary}
            </p>
          )}

          <div className="flex flex-wrap gap-6 text-sm text-gray-600 mb-6">
            <span className="flex items-center gap-2"><MapPin className="h-4 w-4 text-brand-600" />{job.country}{job.region ? `, ${job.region}` : ''}</span>
            <span className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-brand-600" />
              {job.deadline ? <>Apply by: <strong>{deadline.date}</strong></> : <strong>Deadline not stated</strong>}
              {(job.deadline || closed) && (
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${closed || days <= 7 ? 'bg-red-100 text-red-700' : days <= 30 ? 'bg-brand-100 text-brand-700' : 'bg-green-100 text-green-700'}`}>
                  {closed ? 'Closed' : deadline.label}
                </span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap gap-3 items-center">
            <TrackView opportunityId={job.id} />
            <ApplyButton href={job.applicationLink} title={job.title} opportunityId={job.id} closed={closed} />
            <SaveButton opportunityId={job.id} />
          </div>

          {!closed && <TailorApplication opportunityId={job.id} category={job.category} className="mt-5" />}

          <div className="mt-5 pt-5 border-t border-gray-100">
            <ShareButtons title={job.title} url={pageUrl} />
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="md:col-span-2 space-y-8 min-w-0">
            {!closed && <ApplyByEmail link={job.applicationLink} />}
            {job.description && (
              <section className="bg-white rounded-2xl border border-gray-100 p-6">
                <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <BookOpen className="h-5 w-5 text-brand-600" /> About this role
                </h2>
                <p className="text-gray-600 text-sm leading-relaxed whitespace-pre-wrap">{job.description}</p>
              </section>
            )}

            <section className="bg-white rounded-2xl border border-gray-100 p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4">Requirements</h2>
              <p className="text-gray-600 text-sm leading-relaxed">{job.eligibility}</p>
            </section>


            {job.skills.length > 0 && (
              <section className="bg-white rounded-2xl border border-gray-100 p-6">
                <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <Star className="h-5 w-5 text-brand-600" /> Required Skills
                </h2>
                <div className="flex flex-wrap gap-2">
                  {job.skills.map((s) => (
                    <span key={s} className="px-3 py-1 bg-brand-50 text-brand-700 rounded-full text-sm font-medium">{s}</span>
                  ))}
                </div>
              </section>
            )}

            {job.requiredDocs.length > 0 && (
              <section className="bg-white rounded-2xl border border-gray-100 p-6">
                <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-brand-600" /> Required Documents
                </h2>
                <ul className="space-y-2">
                  {job.requiredDocs.map((doc) => (
                    <li key={doc} className="flex items-center gap-2 text-sm text-gray-700">
                      <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" />{doc}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <CommentsSection opportunityId={job.id} kind={job.category === 'INTERNSHIP' ? 'internship' : 'job'} />
          </div>

          <div className="space-y-5">
            <div className="bg-emerald-50 rounded-2xl border border-emerald-100 p-5">
              <h3 className="font-semibold text-emerald-900 mb-3">Quick Summary</h3>
              <dl className="space-y-2.5 text-sm">
                <div><dt className="text-gray-500 text-xs">Company</dt><dd className="font-medium text-gray-900">{job.company ?? job.hostOrg}</dd></div>
                <div><dt className="text-gray-500 text-xs">Country</dt><dd className="font-medium text-gray-900">{job.country}</dd></div>
                <div><dt className="text-gray-500 text-xs">Job Type</dt><dd className="font-medium text-gray-900">{job.jobType ?? ' - '}</dd></div>
                {job.salary && <div><dt className="text-gray-500 text-xs">Salary</dt><dd className="font-medium text-emerald-700">{job.salary}</dd></div>}
                <div><dt className="text-gray-500 text-xs">Apply by</dt><dd className="font-medium text-gray-900">{job.deadline ? deadline.date : 'Not stated. Apply early.'}</dd></div>
                <div><dt className="text-gray-500 text-xs">Experience</dt><dd className="font-medium text-gray-900">{job.experienceLevel ?? ' - '}</dd></div>
              </dl>
            </div>

            <GuestPrompt kind="job" />
            {!isLowValueListing(job) && <GoogleAd placement="detail-sidebar" shape="rectangle" />}
          </div>
        </div>
      </div>
    </div>
  )
}
