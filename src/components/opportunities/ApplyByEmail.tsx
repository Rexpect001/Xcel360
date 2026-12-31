import { Mail } from 'lucide-react'
import { applyEmail } from '@/lib/apply-link'

/** The address in full, for listings people answer by email: not everyone's browser can start an email. */
export default function ApplyByEmail({ link }: { link: string | null }) {
  const email = applyEmail(link)
  if (!email) return null
  return (
    <section className="bg-accent-50 border border-accent-200 rounded-2xl p-6">
      <h2 className="font-display text-xl text-ink-900 mb-2 flex items-center gap-2">
        <Mail className="h-5 w-5 text-accent-600" /> How to apply
      </h2>
      <p className="text-sm text-ink-700 leading-relaxed">
        Send your application by email to{' '}
        <a href={`mailto:${email}`} className="font-semibold underline text-ink-900 break-all">{email}</a>
      </p>
    </section>
  )
}
