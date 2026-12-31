'use client'
import { useEffect, useState } from 'react'
import { Loader2, MailCheck } from 'lucide-react'

const RESULT: Record<string, string> = {
  sent: 'We sent you a new link.',
  recent: 'We just sent you a link. Please check your inbox.',
  limit: 'We have sent several links today. Please check your inbox and spam folder.',
  error: 'We could not send the email. Please try again later.',
}

/** Shown until the email is confirmed: the free credits wait for it. `onCheck` looks again when the person comes back to this tab. */
export default function ConfirmEmailNotice({ credits, email, onCheck }: { credits: number; email: string; onCheck: () => void }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')

  useEffect(() => {
    window.addEventListener('focus', onCheck)
    return () => window.removeEventListener('focus', onCheck)
  }, [onCheck])

  const resend = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/auth/verify-email', { method: 'PUT' })
      const data = await res.json()
      if (data.state === 'confirmed') onCheck()
      setResult(res.ok ? data.state : 'error')
    } catch {
      setResult('error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3.5 sm:flex-row sm:items-center">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700"><MailCheck className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1 text-sm text-ink-700">
        <p className="font-semibold text-ink-900">Confirm your email to get your {credits} free credits</p>
        <p className="mt-0.5 break-words" role="status">{RESULT[result] ?? <>Open the link we sent to {email}. Check your spam folder too.</>}</p>
      </div>
      <button type="button" onClick={resend} disabled={busy} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-60">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send the link again
      </button>
    </div>
  )
}
