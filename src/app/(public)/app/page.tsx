import QRCode from 'qrcode'
import Link from 'next/link'
import { BellRing, CalendarClock, Sparkles, PenLine, Smartphone } from 'lucide-react'
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import PageHero from '@/components/layout/PageHero'
import ShareAppButton from './ShareAppButton'

const SITE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'
// Filled in once the app is live in the stores; until then the page says "coming soon".
const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL
const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL

export const metadata = {
  title: 'Get the Xcel360 App',
  description:
    'Scholarship deadline reminders on your phone, matched to your profile. Get the free Xcel360 app for Android and iPhone.',
  alternates: { canonical: '/app' },
  openGraph: {
    title: 'Get the Xcel360 app',
    description: 'Never miss a scholarship deadline: reminders on your phone, matched to your profile.',
    url: '/app',
    images: [DEFAULT_OG_IMAGE],
  },
}

const FEATURES = [
  { icon: BellRing, title: 'Reminders that fit you', text: 'Scholarships that match 90% of your profile remind you 30, 15, 7, 3 and 1 day before they close. Good matches remind you at 14, 7 and 3 days.' },
  { icon: CalendarClock, title: 'Answer from the lock screen', text: 'Tap "I have applied", "Still gathering my documents" or "Remind me later" right on the notification. Your tracker updates itself.' },
  { icon: Sparkles, title: 'Matches, not noise', text: 'Fill in your level, field and target countries once. Xcel360 scores every new scholarship against your profile.' },
  { icon: PenLine, title: 'Writing tools in your pocket', text: 'Draft your statement of purpose, CV and motivation letter with the same AI tools as the website.' },
]

function StoreButton({ href, store }: { href?: string; store: 'play' | 'apple' }) {
  const label = store === 'play' ? 'Google Play' : 'App Store'
  const top = store === 'play' ? 'GET IT ON' : 'Download on the'
  const inner = (
    <>
      <Smartphone className="h-6 w-6" />
      <span className="text-left leading-tight">
        <span className="block text-[10px] tracking-wide opacity-80">{href ? top : 'Coming soon to'}</span>
        <span className="block text-base font-semibold">{label}</span>
      </span>
    </>
  )
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-3 rounded-xl bg-ink-900 text-white px-5 py-3 hover:bg-ink-800 transition-colors">
      {inner}
    </a>
  ) : (
    <span aria-disabled className="inline-flex items-center gap-3 rounded-xl bg-ink-900/70 text-white px-5 py-3 cursor-default">{inner}</span>
  )
}

export default async function GetTheAppPage({ searchParams }: { searchParams: { ref?: string } }) {
  const ref = /^[A-Z0-9]{4,16}$/i.test(searchParams.ref ?? '') ? searchParams.ref!.toUpperCase() : null
  const shareUrl = `${SITE}/app${ref ? `?ref=${ref}` : ''}`
  const qr = await QRCode.toDataURL(shareUrl, { margin: 1, width: 360, color: { dark: '#0b1b33', light: '#ffffff' } })
  const live = Boolean(PLAY_URL || APP_STORE_URL)

  return (
    <div className="min-h-screen bg-white">
      <PageHero
        eyebrow="Xcel360 for Android & iPhone"
        title="Scholarship deadlines, on your phone"
        subtitle="Reminders matched to your profile, answers right from the notification, and the same scholarships and tools as the website. Free."
      >
        <div className="mt-8 flex flex-wrap gap-3">
          <StoreButton href={PLAY_URL} store="play" />
          <StoreButton href={APP_STORE_URL} store="apple" />
        </div>
        {!live && (
          <p className="mt-4 text-sm text-brand-100">
            The app is in final testing. Create a free account now and your profile, saved scholarships and reminders will be waiting in the app.
          </p>
        )}
      </PageHero>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid lg:grid-cols-[1fr_340px] gap-12 items-start">
        <div className="grid sm:grid-cols-2 gap-5">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-surface-200 p-6">
              <div className="w-11 h-11 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center mb-4">
                <f.icon className="h-5 w-5" />
              </div>
              <h2 className="font-display text-lg text-ink-900">{f.title}</h2>
              <p className="text-sm text-ink-600 mt-2 leading-relaxed">{f.text}</p>
            </div>
          ))}
        </div>

        <aside className="rounded-3xl bg-brand-50 border border-brand-100 p-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR code for the Xcel360 app page" width={220} height={220} className="mx-auto rounded-xl bg-white p-2" />
          <p className="mt-4 font-semibold text-ink-900">On a computer?</p>
          <p className="text-sm text-ink-600 mt-1">Scan with your phone camera to open this page there.</p>
          <div className="mt-5">
            <ShareAppButton url={shareUrl} />
          </div>
          <Link
            href={ref ? `/signup?ref=${ref}` : '/signup'}
            className="mt-3 block rounded-xl bg-brand-700 text-white font-semibold py-3 hover:bg-brand-800 transition-colors"
          >
            Create your free account
          </Link>
        </aside>
      </div>
    </div>
  )
}
