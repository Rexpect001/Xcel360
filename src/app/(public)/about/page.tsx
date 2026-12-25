export const revalidate = 60
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import { GraduationCap, Target, Heart, Globe, Quote, Landmark } from 'lucide-react'
import { FOUNDATION } from '@/lib/org'
import Link from 'next/link'
import Image from 'next/image'
import PageHero from '@/components/layout/PageHero'
import HowItWorks from '@/components/landing/HowItWorks'
import TeamSection from '@/components/about/TeamSection'
import { TEAM, TEAM_READY } from '@/data/team'

// Placeholders are for local preview only; the live site waits until everyone has a photo
const showTeam = TEAM_READY || process.env.NODE_ENV !== 'production'

export const metadata = {
  title: 'About Us: Our Mission & Story',
  description:
    'Xcel360 closes the information gap for African students seeking scholarships abroad. Read the founder\'s story and the mission behind the platform.',
  alternates: { canonical: '/about' },
  openGraph: {
    title: 'About Xcel360',
    description: 'Our mission: no African student should miss a scholarship opportunity because of lack of information.',
    url: '/about',
    images: [DEFAULT_OG_IMAGE],
  },
}

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white">
      <PageHero
        eyebrow="Our Story"
        title="About Xcel360"
        subtitle="We believe every talented student deserves access to world-class education - regardless of where they come from or how much their family earns."
        className="pb-24"
      />

      {/* Founder's story */}
      <div className="max-w-5xl mx-auto px-4 pt-16">
        <div className="relative bg-brand-50 border border-brand-100 rounded-3xl overflow-hidden grid md:grid-cols-5">
          {/* Portrait: transparent cut-out, sits on the card's bottom edge */}
          <div className="md:col-span-2 relative flex items-end justify-center pt-8 md:pt-12 px-6 md:px-0 bg-gradient-to-b from-brand-50 to-brand-100/70">
            <Image
              src="/brand/founder-alabi-johnson.webp"
              alt="Alabi Johnson Sunday, founder of Xcel360"
              width={1200}
              height={1122}
              sizes="(min-width: 768px) 400px, 80vw"
              className="w-full max-w-xs md:max-w-none h-auto"
              priority
            />
          </div>
          <div className="md:col-span-3 p-8 md:p-10 md:pl-8">
          <Quote className="h-8 w-8 text-brand-300 mb-4" />
          <p className="text-lg md:text-xl text-gray-800 leading-relaxed font-medium">
            Xcel360 was founded by Alabi Johnson Sunday. The idea came from a simple, personal
            experience: during university in Ekiti State, Nigeria, exposure to scholarships and global
            opportunities came far later than it should have - not because the opportunities
            weren&apos;t there, but because the information never reached the people who needed
            it most.
          </p>
          <p className="mt-5 text-gray-600 leading-relaxed">
            That gap between opportunity and awareness is what Xcel360 exists to close. Our goal
            is to bring scholarship and opportunity information closer to students everywhere -
            especially in places where that information rarely reaches - so that no talented
            student misses a fully funded opportunity simply because they never heard about it.
          </p>
          <div className="mt-6 border-l-4 border-brand-600 pl-4">
            <p className="font-semibold text-gray-900">Alabi Johnson Sunday</p>
            <p className="text-sm text-gray-500">Founder, Xcel360 &middot; {FOUNDATION.name}</p>
          </div>
          </div>
        </div>
      </div>

      {/* The legal entity behind the brand - funders and partners look for this */}
      <div id="foundation" className="max-w-4xl mx-auto px-4 pt-12 scroll-mt-24">
        <div className="flex flex-col md:flex-row gap-6 md:items-center border border-gray-200 rounded-3xl p-8 md:p-10">
          <div className="w-14 h-14 bg-brand-600 rounded-2xl flex items-center justify-center shrink-0">
            <Landmark className="h-7 w-7 text-white" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 mb-2">Who we are</p>
            <h2 className="text-2xl font-bold text-gray-900 mb-3">An initiative of the {FOUNDATION.name}</h2>
            <p className="text-gray-600 leading-relaxed">
              Xcel360 is run by the {FOUNDATION.name}
              {FOUNDATION.registrationNumber && `, registered in Nigeria (${FOUNDATION.registrationNumber})`}.
              The Foundation&apos;s work is to widen access to education and global opportunities for
              African students. Xcel360 is how most people meet that work: the scholarship platform,
              the app, mentorship, cohort programmes, competitions and events all sit under it.
            </p>
            <Link href="/impact" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">
              See our track record &rarr;
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 pt-12 pb-14">
        <div className="grid md:grid-cols-2 gap-12">
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-4">Our Mission</h2>
            <p className="text-gray-600 leading-relaxed">
              Xcel360 exists to close the information gap in scholarship discovery. Too many students miss out on fully-funded opportunities simply because they didn&apos;t know they existed or missed the deadline.
            </p>
            <p className="text-gray-600 leading-relaxed mt-4">
              We aggregate opportunities, provide tracking tools, connect students with mentors, and send timely reminders  -  so that talent, not information access, determines who gets funded.
            </p>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-4">What we do</h2>
            <ul className="space-y-3">
              {[
                { icon: Globe, text: 'Share thousands of hand-checked scholarships, jobs and internships' },
                { icon: Target, text: 'Help students track applications and deadlines' },
                { icon: Heart, text: 'Connect students with scholars and mentors' },
                { icon: GraduationCap, text: 'Send smart reminders before deadlines' },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-brand-50 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Icon className="h-4 w-4 text-brand-600" />
                  </div>
                  <span className="text-gray-600 text-sm leading-relaxed">{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {showTeam && <TeamSection team={TEAM} />}

      <HowItWorks />

      <div className="max-w-4xl mx-auto px-4 pb-16">
        <div className="bg-brand-50 rounded-2xl p-8 text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-3">Join the community</h2>
          <p className="text-gray-500 mb-6">Start your scholarship journey today. It&apos;s completely free.</p>
          <div className="flex flex-wrap gap-4 justify-center">
            <Link
              href="/signup"
              className="bg-brand-600 text-white px-8 py-3 rounded-xl font-semibold hover:bg-brand-700 transition-colors"
            >
              Create Free Account
            </Link>
            <Link
              href="/contact"
              className="border-2 border-brand-600 text-brand-700 px-8 py-3 rounded-xl font-semibold hover:bg-brand-50 transition-colors"
            >
              Contact Us
            </Link>
          </div>
        </div>

        {/* Trust & legal - quick access to our policies */}
        <div className="mt-12 border-t border-gray-100 pt-8">
          <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-widest text-center mb-4">
            Trust & Transparency
          </h2>
          <div className="flex flex-wrap justify-center gap-4">
            <Link
              href="/privacy"
              className="inline-flex items-center gap-2 bg-white border border-gray-200 text-gray-700 px-5 py-2.5 rounded-xl text-sm font-medium hover:border-brand-300 hover:text-brand-700 transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className="inline-flex items-center gap-2 bg-white border border-gray-200 text-gray-700 px-5 py-2.5 rounded-xl text-sm font-medium hover:border-brand-300 hover:text-brand-700 transition-colors"
            >
              Terms of Service
            </Link>
          </div>
          <p className="text-xs text-gray-400 text-center mt-4">
            We take your data seriously - read exactly what we collect and how it protects you.
          </p>
        </div>
      </div>
    </div>
  )
}
