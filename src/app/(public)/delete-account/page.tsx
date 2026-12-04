import Link from 'next/link'
import { getAuth } from '@/lib/auth'
import PageHero from '@/components/layout/PageHero'
import DeleteAccountForm from './DeleteAccountForm'
import ClearActivityButton from './ClearActivityButton'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Delete your Xcel360 account',
  description: 'How to delete your Xcel360 account, or only some of your data, on the website or in the Xcel360 app.',
  alternates: { canonical: '/delete-account' },
  robots: { index: true, follow: true },
}

/** Public account-deletion page (Google Play requires a web link for deletion requests). */
export default async function DeleteAccountPage() {
  const session = await getAuth()
  return (
    <div className="min-h-screen bg-white">
      <PageHero eyebrow="Your data" title="Delete your Xcel360 account" subtitle="Xcel360 (thexcel360.com and the Xcel360 app). Delete your whole account, or only some of your data, at any time." />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-10 text-ink-700">
        <section className="space-y-3">
          <h2 className="font-display text-2xl text-ink-900">What gets deleted</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li>Your account, name, email and password</li>
            <li>Your profile (study level, fields, countries, course)</li>
            <li>Saved scholarships, application tracker and checklists</li>
            <li>AI drafts (CV, SOP, letters) and your AI credit balance</li>
            <li>Notifications, reminder answers and phones registered for notifications</li>
            <li>Your activity used for suggestions (listings opened, searches, Apply clicks)</li>
            <li>Your email from our newsletter list</li>
          </ul>
          <p className="text-sm text-ink-500">
            Deletion is immediate and cannot be undone. Unused credits are not refunded. Nothing else is kept, except
            a one-line note in our admin log that the account (by email address) was deleted, and payment receipts
            held by Paystack or Google Play, which those providers keep under their own legal retention rules.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl text-ink-900">In the Xcel360 app</h2>
          <p>
            Open the <strong>Profile</strong> tab, scroll to the bottom, tap <strong>Manage account</strong>, then
            <strong> Delete account</strong>, and confirm.
          </p>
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

        <section id="delete-some-data" className="space-y-3 scroll-mt-24">
          <h2 className="font-display text-2xl text-ink-900">Delete some of your data and keep your account</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li><strong>AI drafts:</strong> open a draft and tap Delete. It goes to Trash and is removed for good after 30 days (or delete it from Trash to remove it at once).</li>
            <li><strong>Saved scholarships and applications:</strong> tap the bookmark again, or remove them from your tracker.</li>
            <li><strong>Profile details</strong> (nationality, birth year, grades and the rest): edit your profile and clear any field. All of them are optional.</li>
            <li><strong>Notifications and emails:</strong> turn them off in your profile settings; unsubscribe links are in every email.</li>
            <li><strong>Activity history used for suggestions:</strong> clear it below. Your account, profile, saved list and drafts stay.</li>
          </ul>
          {session?.user ? (
            <ClearActivityButton />
          ) : (
            <p className="text-sm">
              <Link href="/signin?callbackUrl=/delete-account%23delete-some-data" className="text-brand-700 font-semibold underline">Sign in</Link>{' '}
              to clear your activity history, or use the contact form below.
            </p>
          )}
          <p className="text-sm text-ink-500">Activity we keep is deleted automatically after about 13 months; the record of which suggestions you were shown, after 4 months.</p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-2xl text-ink-900">Can&apos;t sign in?</h2>
          <p>
            Use <Link href="/contact" className="text-brand-700 font-semibold underline">the contact form</Link> with the email on your
            account and the subject &quot;Delete my account&quot; (or &quot;Delete my data&quot; and what you want removed).
            We do it within 7 days and confirm by email.
          </p>
        </section>
      </div>
    </div>
  )
}
