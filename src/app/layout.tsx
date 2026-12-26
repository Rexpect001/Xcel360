import type { Metadata } from 'next'
import { DEFAULT_OG_IMAGE } from '@/lib/og'
import { Space_Grotesk } from 'next/font/google'
import './globals.css'
import { Toaster } from 'react-hot-toast'
import AskDialog from '@/components/ui/AskDialog'
import { ADSENSE_CLIENT } from '@/lib/ads'

// Brand type: one typeface across the site and the mobile app: Space Grotesk (weights 300-700)
const sans = Space_Grotesk({ subsets: ['latin'], display: 'swap', variable: '--font-sans' })

const BASE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://thexcel360.com'

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: {
    default: 'Xcel360  -  Scholarships, CV Tools & Deadline Tracking',
    template: '%s  -  Xcel360',
  },
  description:
    'Xcel360 helps African students discover fully funded scholarships, track application deadlines, and prepare stronger CVs and applications.',
  keywords: [
    'scholarships for Africans',
    'fully funded scholarships',
    'study abroad scholarships',
    'scholarship deadlines',
    'Nigerian scholarships',
    'undergraduate scholarships',
    'postgraduate scholarships',
    'PhD scholarships',
    'academic CV builder',
    'scholarship tracker',
    'Xcel360',
  ],
  authors: [{ name: 'Xcel360', url: BASE }],
  creator: 'Xcel360',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: BASE,
    siteName: 'Xcel360',
    title: 'Xcel360  -  Scholarships, CV Tools & Deadline Tracking',
    description:
      'Discover fully funded scholarships, track deadlines, and prepare stronger applications in one place.',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Xcel360  -  Scholarships, CV Tools & Deadline Tracking',
    description:
      'Discover fully funded scholarships, track deadlines, and prepare stronger applications.',
    images: [DEFAULT_OG_IMAGE.url],
    creator: '@Xcel_360',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  // No site-wide canonical: a canonical set here is inherited by every page that
  // doesn't set its own, which told Google those pages were copies of the homepage.
  // Each indexable page declares its own canonical instead.
  icons: {
    icon: [{ url: '/icon.png', type: 'image/png' }],
    apple: '/apple-icon.png',
  },
  verification: {
    // One tag per Search Console owner account. Keep both: removing one
    // unverifies that account.
    google: ['HqtM8s2pElCiihxma2gV07HWCRTF8hM4J6AZ9gPGaW0', 'W-8fxs-kTqy52DL5RwgO6jM0bbHq7iMrT9PMR-zCoMg'],
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <head>
        <meta name="theme-color" content="#2266b1" />
        <meta name="google-adsense-account" content={ADSENSE_CLIENT} />
        {/* Sabilytics web analytics */}
        <script
          async
          src="https://www.sabilytics.com/script.js"
          data-site="io40e6jzo2c5"
          data-domain="thexcel360.com"
        />
      </head>
      <body className="font-sans">
        {children}
        <AskDialog />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            className: '!rounded-2xl !bg-white !text-ink-900 !text-sm !font-medium !shadow-xl ring-1 ring-ink-900/5',
            success: { iconTheme: { primary: '#2266b1', secondary: '#ffffff' } },
            error: { iconTheme: { primary: '#dc2626', secondary: '#ffffff' } },
          }}
        />
      </body>
    </html>
  )
}
