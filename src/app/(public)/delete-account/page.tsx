import Link from 'next/link'
import { getAuth } from '@/lib/auth'
import PageHero from '@/components/layout/PageHero'
import DeleteAccountForm from './DeleteAccountForm'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Delete your Xcel360 account',
  description: 'How to permanently delete your Xcel360 account and data, on the website or in the Xcel360 app.',
  alternates: { canonical: '/delete-account' },
  robots: { index: true, follow: true },
}

/** Public account-deletion page (Google Play requires a web link for deletion requests). */
export default async function DeleteAccountPage() {
  const session = await getAuth()
  return (
    <div className="min-h-screen bg-white">
      <PageHero eyebrow="Your data" title="Delete your Xcel360 account" subtitle="You can permanently delete your account and its data at any time." />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-10 text-ink-700">
        <section className="space-y-3">
          <h2 className="font-display text-2xl text-ink-900">What gets deleted</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li>Your account, name, email and password</li>
            <li>Your profile (study level, fields, countries, course)</li>
            <li>Saved scholarships, application tracker and checklists</li>
            <li>AI drafts (CV, SOP, letters) and your AI credit balance</li>
            <li>Notifications, reminder answers and phones registered for notifications</li>
            <li>Your email from our newsletter list</li>
          </ul>
          <p className="text-sm text-ink-500">
            Deletion is immediate and cannot be undone. Unused credits are not refunded. Records we must keep by law
            (for example payment receipts held by Paystack or Google Play) stay with those providers.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl text-ink-900">In the Xcel360 app</h2>
          <p>Open the <strong>Profile</strong> tab, scroll down and tap <strong>Delete account</strong>, then confirm.</p>
        </section>

        <section className="space-y-4">
          <h2 className="font-display text-2xl text-ink-900">On the website</h2>
          {session?.user ? (
            <DeleteAccountForm email={session.user.email ?? ''} />
          ) : (
            <p>
              <Link href="/signin?callbackUrl=/delete-account" className="text-brand-700 font-semibold underline">Sign in</Link>{' '}
              and come back to this page to delete your account.
            </p>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-2xl text-ink-900">Can&apos;t sign in?</h2>
          <p>
            Use <Link href="/contact" className="text-brand-700 font-semibold underline">the contact form</Link> with the email on your
            account and the subject &quot;Delete my account&quot;. We delete it within 7 days and confirm by email.
          </p>
        </section>
      </div>
    </div>
  )
}
