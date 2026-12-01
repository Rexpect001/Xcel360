import QRCode from 'qrcode'
import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import { BellRing, Target, PenLine, RefreshCw, CheckCircle2, UserRound, Sparkles, Send, ShieldCheck, Smartphone } from 'lucide-react'
import prisma from '@/lib/prisma'
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import BrandPattern from '@/components/brand/BrandPattern'
import ShareAppButton from './ShareAppButton'
import EarlyAccessForm from './EarlyAccessForm'

const SITE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'
// Set once the app is live in each store; until then the page runs Android early access.
const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL
const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL

export const metadata = {
  title: 'Xcel360 App: Scholarship Deadlines, Handled',
  description:
    'Find fully funded scholarships matched to your profile, get reminders before every deadline, and write stronger applications. Xcel360 for Android.',
  alternates: { canonical: '/app' },
  openGraph: {
    title: 'Xcel360 for Android: every scholarship deadline, handled',
    description: 'Scholarships matched to your profile, reminders before every deadline, and AI writing tools. Join Android early access.',
    url: '/app',
    images: [DEFAULT_OG_IMAGE],
  },
}

/** Real platform numbers, refreshed hourly. */
const getStats = unstable_cache(
  async () => {
    try {
      const [open, students, countries] = await Promise.all([
        prisma.opportunity.count({ where: { status: 'OPEN' } }),
        prisma.user.count({ where: { status: 'ACTIVE' } }),
        prisma.opportunity.findMany({ where: { status: 'OPEN' }, distinct: ['country'], select: { country: true } }),
      ])
      return { open, students, countries: countries.length }
    } catch {
      return null
    }
  },
  ['app-page-stats'],
  { revalidate: 3600 },
)

/** 783 -> "750+", 1240 -> "1,200+"; small numbers stay exact. */
function roundDown(n: number) {
  if (n < 50) return String(n)
  const step = n >= 1000 ? 100 : 50
  return `${(Math.floor(n / step) * step).toLocaleString()}+`
}

const FEATURES = [
  {
    icon: Target,
    title: 'Matched to you, not to everyone',
    text: 'Tell us your study level, field and target countries once. Every new scholarship is scored against your profile, so the best fits rise to the top and the noise falls away.',
  },
  {
    icon: BellRing,
    title: 'Reminders that know what matters',
    text: 'Strong matches remind you 30, 15, 7, 3 and 1 day before they close. Good matches at 14, 7 and 3 days. Saved scholarships follow the schedule you choose.',
  },
  {
    icon: CheckCircle2,
    title: 'Answer without opening the app',
    text: 'Tap "I have applied", "Still gathering my documents" or "Remind me later" right on the notification. Your application tracker and checklist update themselves.',
  },
  {
    icon: PenLine,
    title: 'Write a stronger application',
    text: 'AI tools draft your CV, statement of purpose and motivation letters from your own details, ready for you to edit in your voice. 100 free credits to start.',
  },
  {
    icon: RefreshCw,
    title: 'One account, everywhere',
    text: 'Your profile, saved scholarships, applications and drafts are the same on your phone and on thexcel360.com. Sign in with Google in one tap.',
  },
  {
    icon: ShieldCheck,
    title: 'Your data stays yours',
    text: 'No contacts, no location tracking, no selling your details. Delete your account and data from the app at any time.',
  },
]

const STEPS = [
  { icon: UserRound, title: 'Build your profile', text: 'Two minutes: study level, field, target countries and your degree.' },
  { icon: Sparkles, title: 'Get matched and reminded', text: 'See your best-fit scholarships and get a nudge before each deadline.' },
  { icon: Send, title: 'Apply with confidence', text: 'Track every application, tick off documents and draft with AI.' },
]

const FAQ = [
  { q: 'Is the app free?', a: 'Yes. Browsing, matching, saving and reminders are free. The AI writing tools use credits: you get 100 free, can earn more by inviting friends or watching a short ad, or buy a pack.' },
  { q: 'Which phones does it work on?', a: 'Android phones running Android 7 or newer, through Google Play. An iPhone version will follow.' },
  { q: 'Do I need a new account?', a: 'No. Sign in with the same Google account or email you use on thexcel360.com and everything is already there.' },
  { q: 'How does early access work?', a: 'Join with the Google account email on your Android phone. We send you an invitation link, you install Xcel360 from Google Play, and your feedback shapes the public launch.' },
  { q: 'What happens to my data?', a: 'We use your profile only to match scholarships and send the reminders you ask for. Read the privacy policy, or delete your account any time in the app or at thexcel360.com/delete-account.' },
]

/** A phone showing the app, drawn in HTML so it stays sharp and on-brand. */
function PhoneMock() {
  const cards = [
    { match: 96, title: 'Fully funded Master\'s in the UK', meta: 'United Kingdom · Master\'s', days: 7, hot: true },
    { match: 91, title: 'Graduate scholarship for African students', meta: 'Germany · Master\'s', days: 15 },
    { match: 84, title: 'PhD fellowship in Data Science', meta: 'Canada · PhD', days: 30 },
  ]
  return (
    <div className="relative mx-auto w-[280px] sm:w-[300px]">
      <div className="rounded-[2.6rem] bg-ink-950 p-3 shadow-2xl shadow-ink-950/40 ring-1 ring-white/10">
        <div className="relative overflow-hidden rounded-[2rem] bg-[#f4f7fb]">
          <div className="bg-gradient-to-br from-[#2a76c6] to-[#174a8c] px-5 pt-8 pb-6 text-white">
            <p className="text-[11px] uppercase tracking-wider text-brand-100">Good morning</p>
            <p className="font-display text-xl mt-0.5">Your top matches</p>
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px]">
              <BellRing className="h-3 w-3" /> 3 deadlines this month
            </div>
          </div>
          <div className="space-y-2.5 p-3.5 pb-6">
            {cards.map((c) => (
              <div key={c.title} className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-ink-100">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">{c.match}% match</span>
                  <span className={`text-[10px] font-semibold ${c.hot ? 'text-amber-700' : 'text-ink-500'}`}>Closes in {c.days} days</span>
                </div>
                <p className="mt-1.5 text-[13px] font-semibold leading-snug text-ink-900">{c.title}</p>
                <p className="text-[11px] text-ink-500">{c.meta} · Fully funded</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Notification with answer buttons */}
      <div className="absolute -left-6 sm:-left-16 top-[46%] w-[260px] rounded-2xl bg-white/95 p-3 shadow-xl ring-1 ring-ink-100 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#2266b1]"><BellRing className="h-3.5 w-3.5 text-white" /></span>
          <span className="text-[11px] font-semibold text-ink-900">Xcel360</span>
          <span className="ml-auto text-[10px] text-ink-400">now</span>
        </div>
        <p className="mt-1.5 text-[12px] font-semibold text-ink-900">96% match closes in 7 days</p>
        <p className="text-[11px] text-ink-500 leading-snug">Fully funded Master&apos;s in the UK. Have you started?</p>
        <div className="mt-2 flex gap-1.5 text-[10px] font-semibold text-[#2266b1]">
          <span className="rounded-full bg-brand-50 px-2 py-1">I have applied</span>
          <span className="rounded-full bg-brand-50 px-2 py-1">Remind me later</span>
        </div>
      </div>
    </div>
  )
}

function StoreBadge({ store, href }: { store: 'play' | 'apple'; href?: string }) {
  const label = store === 'play' ? 'Google Play' : 'App Store'
  const sub = href ? (store === 'play' ? 'Get it on' : 'Download on the') : store === 'play' ? 'Early access on' : 'Coming later to'
  const inner = (
    <>
      <Smartphone className="h-5 w-5 opacity-90" />
      <span className="leading-tight text-left">
        <span className="block text-[10px] uppercase tracking-wider opacity-75">{sub}</span>
        <span className="block text-sm font-semibold">{label}</span>
      </span>
    </>
  )
  const cls = 'inline-flex items-center gap-2.5 rounded-xl px-4 py-2.5 ring-1 transition-colors'
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${cls} bg-white text-ink-900 ring-white hover:bg-brand-50`}>{inner}</a>
  ) : (
    <span className={`${cls} ${store === 'play' ? 'bg-white/10 text-white ring-white/25' : 'bg-transparent text-brand-100 ring-white/15'}`}>{inner}</span>
  )
}

export default async function GetTheAppPage({ searchParams }: { searchParams: { ref?: string } }) {
  const ref = /^[A-Z0-9]{4,16}$/i.test(searchParams.ref ?? '') ? searchParams.ref!.toUpperCase() : null
  const shareUrl = `${SITE}/app${ref ? `?ref=${ref}` : ''}`
  const [qr, stats] = await Promise.all([
    QRCode.toDataURL(shareUrl, { margin: 1, width: 360, color: { dark: '#0b1b33', light: '#ffffff' } }),
    getStats(),
  ])
  const live = Boolean(PLAY_URL)

  return (
    <div className="bg-white">
      {/* Hero */}
      <section className="relative overflow-hidden bg-hero-gradient text-white pt-28 pb-20 lg:pb-28">
        <BrandPattern opacity={0.08} />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
          <div>
            <p className="eyebrow !text-[#f0c766] mb-4">Xcel360 for Android</p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl tracking-tight leading-[1.05]">
              Every scholarship deadline, handled.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-brand-100 leading-relaxed">
              Xcel360 finds fully funded scholarships that fit your profile, reminds you before every deadline,
              and helps you write an application worth reading. All from your phone.
            </p>
            <div className="mt-8">
              {live ? (
                <a href={PLAY_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#e8b84a] px-6 py-3.5 font-semibold text-ink-950 hover:bg-[#f0c766]">
                  Get it on Google Play
                </a>
              ) : (
                <EarlyAccessForm tone="dark" />
              )}
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <StoreBadge store="play" href={PLAY_URL} />
              <StoreBadge store="apple" href={APP_STORE_URL} />
            </div>
          </div>
          <div className="pt-6 lg:pt-0">
            <PhoneMock />
          </div>
        </div>
      </section>

      {/* Proof */}
      {stats && (
        <section className="border-b border-surface-200 bg-white">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-10 sm:px-6 md:grid-cols-4">
            {[
              [roundDown(stats.open), 'open opportunities right now'],
              [roundDown(stats.students), 'students already on Xcel360'],
              [String(stats.countries), 'study destinations'],
              ['5', 'reminders before a top match closes'],
            ].map(([value, label]) => (
              <div key={label} className="text-center md:text-left">
                <p className="font-display text-3xl sm:text-4xl text-ink-900">{value}</p>
                <p className="mt-1 text-sm text-ink-500">{label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <p className="eyebrow mb-3">Why students use Xcel360</p>
          <h2 className="font-display text-3xl sm:text-4xl text-ink-900 tracking-tight">Built for the months between finding a scholarship and winning it.</h2>
        </div>
        <div className="mt-12 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title}>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-xl text-ink-900">{f.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-surface-50 border-y border-surface-200">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <p className="eyebrow mb-3">How it works</p>
          <h2 className="font-display text-3xl sm:text-4xl text-ink-900 tracking-tight">From profile to application in three steps.</h2>
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-2xl bg-white p-7 ring-1 ring-surface-200">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2266b1] text-sm font-semibold text-white">{i + 1}</span>
                  <s.icon className="h-5 w-5 text-brand-700" />
                </div>
                <h3 className="mt-5 font-display text-xl text-ink-900">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-600">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
        <h2 className="font-display text-3xl sm:text-4xl text-ink-900 tracking-tight">Questions, answered.</h2>
        <div className="mt-10 divide-y divide-surface-200 border-y border-surface-200">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink-900">
                {f.q}
                <span className="text-xl leading-none text-ink-400 transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-600">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-6 text-sm text-ink-500">
          More detail in our <Link href="/privacy" className="font-semibold text-brand-700 underline">privacy policy</Link>.
        </p>
      </section>

      {/* Closing CTA */}
      <section className="relative overflow-hidden bg-hero-gradient text-white">
        <BrandPattern opacity={0.08} />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_auto]">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl tracking-tight">{live ? 'Get Xcel360 on your phone.' : 'Be among the first on Android.'}</h2>
            <p className="mt-4 max-w-xl text-brand-100 leading-relaxed">
              {live
                ? 'Free on Google Play. Sign in with the account you already use on thexcel360.com.'
                : 'Early-access members get the app before the public launch and help shape what we build next.'}
            </p>
            <div className="mt-8">{live ? null : <EarlyAccessForm tone="dark" />}</div>
            <p className="mt-6 text-sm text-brand-100">
              New to Xcel360?{' '}
              <Link href={ref ? `/signup?ref=${ref}` : '/signup'} className="font-semibold text-white underline">Create your free account</Link>{' '}
              on the web today.
            </p>
          </div>
          <div className="rounded-3xl bg-white p-6 text-center text-ink-900 shadow-xl lg:w-72">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code to open this page on your phone" width={200} height={200} className="mx-auto" />
            <p className="mt-3 font-semibold">Open on your phone</p>
            <p className="mt-1 text-sm text-ink-500">Scan with your camera.</p>
            <div className="mt-4">
              <ShareAppButton url={shareUrl} />
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
