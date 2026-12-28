import QRCode from 'qrcode'
import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import { Gift, Moon, RefreshCw, ShieldCheck } from 'lucide-react'
import prisma from '@/lib/prisma'
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import { creditDisplay } from '@/lib/credit-settings'
import { liveOpportunityWhere } from '@/lib/opportunity-filters'
import { cn } from '@/lib/utils'
import BrandPattern from '@/components/brand/BrandPattern'
import JsonLd from '@/components/seo/JsonLd'
import ShareAppButton from './ShareAppButton'

const SITE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'
const PLAY_LISTING = 'https://play.google.com/store/apps/details?id=com.thexcel360.app'
// The referrer shows up in Play Console, so installs from this page can be counted.
const PLAY_URL = `${PLAY_LISTING}&referrer=${encodeURIComponent('utm_source=thexcel360.com&utm_medium=app_page')}`

const DESCRIPTION =
  'Find scholarships that fit your profile, get reminders before they close, and write your CV and SOP with AI help. Free on Google Play.'

export const metadata = {
  title: 'Xcel360 App for Android: Free on Google Play',
  description: DESCRIPTION,
  alternates: { canonical: '/app' },
  openGraph: {
    title: 'Xcel360 is on Google Play',
    description: DESCRIPTION,
    url: '/app',
    images: [DEFAULT_OG_IMAGE],
  },
}

/** Real platform numbers, refreshed hourly. */
const getStats = unstable_cache(
  async () => {
    try {
      const [open, students] = await Promise.all([
        prisma.opportunity.count({ where: liveOpportunityWhere({ category: 'SCHOLARSHIP' }) }),
        prisma.user.count({ where: { status: 'ACTIVE' } }),
      ])
      return { open, students }
    } catch {
      return null
    }
  },
  ['app-page-stats-v2'],
  { revalidate: 3600 },
)

/** 783 -> "750+", 1240 -> "1,200+"; small numbers stay exact. */
function roundDown(n: number) {
  if (n < 50) return String(n)
  const step = n >= 1000 ? 100 : 50
  return `${(Math.floor(n / step) * step).toLocaleString('en')}+`
}

/** Screens of the app itself (public/brand/app), captured with an example student. */
const FEATURES = [
  {
    shot: 'explore',
    alt: 'Explore screen: a search for Oxford showing open, fully funded scholarships with their deadlines',
    title: 'Find the ones you can win',
    text: 'Search scholarships, internships and jobs that are open now. Add your level, field and target countries, and your best matches move to the top of Home.',
    points: ['Level, funding and deadline on every card', 'A match score that tells you why it fits'],
  },
  {
    shot: 'notices',
    alt: 'A reminder that a 96% match closes in 15 days, with buttons to answer it',
    title: 'Hear about it before it closes',
    text: 'Strong matches remind you 30, 15, 7, 3 and 1 day before the deadline. Tell us you have applied and the reminders stop.',
    points: ['Answer with one tap', 'Alerts when new scholarships match you'],
    crop: true,
  },
  {
    shot: 'tracker',
    alt: 'Applications screen: one scholarship being prepared with 3 of 4 documents ready, one submitted and two saved',
    title: 'Know where every application stands',
    text: 'Move each one from saved to submitted, tick off your documents, and see what is still missing.',
    points: ['A document checklist for each application', 'Interviews and results in the same place'],
  },
  {
    shot: 'write',
    alt: 'Statement of Purpose tool with a draft written for a KU Leuven scholarship',
    title: 'Start writing with a draft',
    text: 'Pick a scholarship and get a CV, statement of purpose or cover letter built from your own details. Edit it until it sounds like you.',
    points: ['Written for the scholarship you chose', 'Download as Word or PDF'],
  },
]

const EXTRAS = [
  { icon: RefreshCw, title: 'Same account as the website', text: 'Saved scholarships, applications and drafts are on both.' },
  { icon: Moon, title: 'Light and dark mode', text: 'Follows your phone, or choose one yourself.' },
  { icon: ShieldCheck, title: 'Your account, your choice', text: 'Delete your account and data from the app at any time.' },
]

function PlayBadge({ className }: { className?: string }) {
  return (
    <a href={PLAY_URL} target="_blank" rel="noopener noreferrer" className={cn('inline-block rounded-lg transition-opacity hover:opacity-90', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/google-play-badge.png" alt="Get it on Google Play" width={564} height={168} className="h-14 w-auto sm:h-16" />
    </a>
  )
}

/** A phone around a real app screen. `crop` shows only the top part of the screen. */
function Phone({ shot, alt, className, crop, eager }: { shot: string; alt: string; className?: string; crop?: boolean; eager?: boolean }) {
  const dark = shot.endsWith('-dark')
  return (
    <div className={cn('rounded-[2.4rem] bg-ink-950 p-2 shadow-2xl shadow-ink-950/30 ring-1 ring-white/15', className)}>
      <div className={cn('overflow-hidden rounded-[1.95rem]', dark ? 'bg-[#0b111c]' : 'bg-surface-50')}>
        <div aria-hidden className="flex h-7 items-center justify-center">
          <span className={cn('h-2.5 w-2.5 rounded-full', dark ? 'bg-ink-700' : 'bg-ink-950')} />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/brand/app/${shot}.webp`}
          alt={alt}
          width={780}
          height={1600}
          loading={eager ? 'eager' : 'lazy'}
          className={cn('block w-full', crop ? 'aspect-[780/1000] object-cover object-top' : 'h-auto')}
        />
      </div>
    </div>
  )
}

export default async function GetTheAppPage({ searchParams }: { searchParams: { ref?: string } }) {
  const ref = typeof searchParams.ref === 'string' && /^[A-Z0-9]{4,16}$/i.test(searchParams.ref) ? searchParams.ref.toUpperCase() : null
  const shareUrl = `${SITE}/app${ref ? `?ref=${ref}` : ''}`
  const [qr, stats, credits] = await Promise.all([
    // An invited friend needs this page on their phone too: it shows the code to type in at sign-up
    QRCode.toDataURL(ref ? shareUrl : PLAY_URL, { margin: 1, width: 400, color: { dark: '#0e2643', light: '#ffffff' } }),
    getStats(),
    creditDisplay(),
  ])

  const faq = [
    { q: 'Is the app free?', a: `Yes. Searching, matching, saving, tracking and reminders are free, and the app shows some ads. The AI writing tools use credits: you get ${credits.freeCredits} free when you join, and you can earn or buy more.` },
    { q: 'Which phones does it work on?', a: 'Android phones running Android 7 or newer. There is no iPhone app yet, but everything works in your iPhone browser at thexcel360.com.' },
    { q: 'I already use the website. Do I need a new account?', a: 'No. Sign in with the same email or Google account and your saved scholarships, applications and drafts will be there.' },
    { q: 'Does Xcel360 apply for me?', a: 'No. We help you find, prepare and keep track. You apply on the official website, and the app takes you there.' },
    { q: 'I joined early access. What should I do?', a: 'Open the Google Play page and update or install the app as usual. Your account stays the same.' },
  ]

  return (
    <div className="overflow-x-clip bg-white">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'MobileApplication',
          name: 'Xcel360',
          operatingSystem: 'Android 7.0 or later',
          applicationCategory: 'EducationalApplication',
          description: DESCRIPTION,
          url: `${SITE}/app`,
          installUrl: PLAY_LISTING,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'NGN' },
        }}
      />

      {/* Hero */}
      <section className="relative overflow-hidden bg-hero-gradient text-white">
        <BrandPattern opacity={0.08} />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pt-28 sm:px-6 lg:min-h-[720px] lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
          <div className="text-center lg:pb-20 lg:text-left">
            <h1 className="font-display text-[2.6rem] leading-[1.05] text-white sm:text-6xl xl:text-7xl">
              Your scholarship search, <span className="text-accent-200">in your pocket.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-brand-100 lg:mx-0">
              Find scholarships that fit you, get a reminder before they close, and write your application on your phone.
            </p>

            {ref && (
              <div className="mx-auto mt-7 flex max-w-md items-start gap-3 rounded-2xl bg-white/10 p-4 text-left ring-1 ring-white/20 lg:mx-0">
                <Gift className="mt-0.5 h-5 w-5 shrink-0 text-accent-200" />
                <p className="text-sm leading-relaxed text-brand-50">
                  A friend invited you. Enter the code <strong className="select-all font-bold text-white">{ref}</strong> when you create your account in the app
                  {credits.referralCredits > 0 ? `, and you both get ${credits.referralCredits} extra credits.` : '.'}
                </p>
              </div>
            )}

            <div className="mt-8 flex items-center justify-center gap-6 lg:justify-start">
              <PlayBadge />
              <div className="hidden items-center gap-3 lg:flex">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt="QR code to get the app on your phone" width={80} height={80} className="rounded-lg" />
                <span className="max-w-[7.5rem] text-sm leading-snug text-brand-100">Scan with your phone to get it</span>
              </div>
            </div>
            <p className="mt-5 text-sm text-brand-100">
              Free for Android.
              {stats && ` ${stats.open.toLocaleString('en')} scholarships open now, ${roundDown(stats.students)} students on Xcel360.`}
            </p>
          </div>

          {/* Two real screens, cut off by the bottom of the section */}
          <div className="relative mx-auto h-[430px] w-full max-w-[420px] sm:h-[520px] sm:max-w-[520px] lg:h-[620px] lg:self-end">
            <Phone eager shot="home-dark" alt="The same Home screen in dark mode" className="absolute right-0 top-16 w-[56%] rotate-3 sm:w-[270px] lg:top-20" />
            <Phone eager shot="home" alt="Xcel360 Home screen: new matches this week, popular searches and a 96% match" className="absolute left-0 top-0 w-[64%] sm:w-[300px]" />
          </div>
        </div>
      </section>

      {/* What it does, one real screen at a time */}
      <section aria-label="What the app does" className="mx-auto max-w-6xl space-y-20 px-4 py-20 sm:px-6 lg:space-y-28 lg:py-28">
        {FEATURES.map((f, i) => (
          <div key={f.shot} className="grid items-center gap-10 md:grid-cols-2 lg:gap-20">
            <div className={cn(i % 2 === 1 && 'md:order-2')}>
              <h2 className="font-display text-3xl text-ink-900 sm:text-4xl">{f.title}</h2>
              <p className="mt-4 max-w-md text-lg leading-relaxed text-ink-600">{f.text}</p>
              <ul className="mt-6 max-w-md divide-y divide-surface-200 border-y border-surface-200">
                {f.points.map((p) => <li key={p} className="py-3 font-medium text-ink-800">{p}</li>)}
              </ul>
            </div>
            <div className="flex h-[440px] justify-center overflow-clip rounded-3xl bg-brand-50 px-6 pt-10 sm:h-[500px]">
              <Phone shot={f.shot} alt={f.alt} crop={f.crop} className="h-max w-full max-w-[290px]" />
            </div>
          </div>
        ))}
      </section>

      {/* Smaller things worth knowing */}
      <section className="border-y border-surface-200 bg-surface-50">
        <ul className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-3">
          {EXTRAS.map((e) => (
            <li key={e.title} className="flex gap-4">
              <e.icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
              <div>
                <h3 className="font-semibold text-ink-900">{e.title}</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-ink-600">{e.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
        <h2 className="font-display text-3xl text-ink-900 sm:text-4xl">Before you install</h2>
        <div className="mt-8 divide-y divide-surface-200 border-y border-surface-200">
          {faq.map((f) => (
            <details key={f.q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
                {f.q}
                <span aria-hidden className="text-xl leading-none text-ink-400 transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-600">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-6 text-sm text-ink-500">
          See also our <Link href="/privacy" className="font-semibold text-brand-700 underline">privacy policy</Link> and{' '}
          <Link href="/delete-account" className="font-semibold text-brand-700 underline">how to delete your account</Link>.
        </p>
      </section>

      {/* Closing call to action */}
      <section className="relative overflow-hidden bg-hero-gradient text-white">
        <BrandPattern opacity={0.08} />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_auto]">
          <div className="text-center lg:text-left">
            <h2 className="font-display text-3xl text-white sm:text-5xl">Get your first matches today.</h2>
            <p className="mx-auto mt-4 max-w-lg text-lg leading-relaxed text-brand-100 lg:mx-0">
              Install the app, tell us what you want to study, and see which scholarships fit.
            </p>
            <PlayBadge className="mt-8" />
            <p className="mt-5 text-sm text-brand-100">
              No Android phone?{' '}
              <Link href={ref ? `/signup?ref=${ref}` : '/signup'} className="font-semibold text-white underline">Join free on the web</Link>
            </p>
          </div>
          <div className="mx-auto w-full max-w-xs rounded-3xl bg-white p-6 text-center text-ink-900 shadow-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="" width={200} height={200} className="mx-auto hidden lg:block" />
            <p className="font-semibold lg:mt-3">Know someone applying?</p>
            <p className="mb-4 mt-1 text-sm text-ink-500">Send them the app.</p>
            <ShareAppButton url={shareUrl} />
          </div>
        </div>
      </section>
    </div>
  )
}
