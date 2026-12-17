// ISR: served from cache, refreshed at most every 5 minutes (see src/lib/isr.ts)
export const revalidate = 300
import Link from 'next/link'
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import prisma from '@/lib/prisma'
import { shortenCacheAfterDbFailure } from '@/lib/isr'
import { Quote, BadgeCheck, ArrowRight } from 'lucide-react'
import PageHero from '@/components/layout/PageHero'
import GoogleAd from '@/components/ads/GoogleAd'

export const metadata = {
  title: 'Success Stories  -  Real Students, Real Scholarships',
  description:
    'Stories from African students who won scholarships, jobs and internships with support from Xcel360.',
  alternates: { canonical: '/success-stories' },
  openGraph: {
    title: 'Success Stories  -  Xcel360',
    description: 'Real students, real results. See how Xcel360 members won funded opportunities.',
    url: '/success-stories',
    images: [DEFAULT_OG_IMAGE],
  },
}

// Only real, published stories from Admin are shown. There is deliberately no
// sample fallback: invented testimonials would undermine every real figure we publish.
async function getStories() {
  try {
    return await prisma.successStory.findMany({ where: { published: true }, orderBy: [{ year: 'desc' }, { createdAt: 'desc' }] })
  } catch (error) {
    await shortenCacheAfterDbFailure('success-stories', error)
    return []
  }
}

export default async function SuccessStoriesPage() {
  const stories = await getStories()

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHero
        eyebrow="Community"
        title="Success Stories"
        subtitle="Real students, real scholarships, real impact."
      />

      <div className="max-w-7xl mx-auto px-4 py-12">
        {stories.length === 0 ? (
          <div className="max-w-2xl mx-auto text-center bg-white rounded-3xl border border-gray-100 shadow-sm p-10">
            <BadgeCheck className="h-10 w-10 text-brand-600 mx-auto" />
            <h2 className="mt-4 font-display text-2xl text-gray-900">Our alumni&apos;s stories are coming soon</h2>
            <p className="mt-3 text-gray-600 leading-relaxed">
              We only publish stories that students have told us themselves and agreed to share. If Xcel360 helped
              you win a scholarship, a job or an internship, we would love to hear from you.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/contact?subject=My%20Xcel360%20success%20story"
                className="inline-flex items-center gap-2 bg-brand-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-brand-700 transition-colors"
              >
                Share your story <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/impact"
                className="inline-flex items-center gap-2 border-2 border-brand-600 text-brand-700 px-6 py-3 rounded-xl font-semibold hover:bg-brand-50 transition-colors"
              >
                See our track record
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="grid md:grid-cols-2 gap-6">
              {stories.map((story) => (
                <div key={story.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 hover:shadow-md transition-shadow">
                  <Quote className="h-8 w-8 text-brand-200 mb-4" />
                  <p className="text-gray-700 leading-relaxed mb-6 italic text-lg">&ldquo;{story.quote}&rdquo;</p>
                  <div className="flex items-center gap-4 pt-4 border-t border-gray-50">
                    <div className="w-12 h-12 bg-gradient-to-br from-brand-500 to-brand-700 rounded-full flex items-center justify-center text-white font-bold">
                      {story.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-semibold text-gray-900">{story.name}</div>
                      <div className="text-sm text-brand-600 font-medium">{story.scholarship}</div>
                      <div className="text-sm text-gray-500">{story.university}</div>
                    </div>
                    {story.year && <span className="ml-auto text-sm text-gray-400">{story.year}</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Below the stories grid: full page of content above it, so the ad
                can never outweigh what the visitor came for. No ad on the empty state. */}
            <GoogleAd placement="listing-top" shape="leaderboard" className="mt-10" />
          </>
        )}
      </div>
    </div>
  )
}
