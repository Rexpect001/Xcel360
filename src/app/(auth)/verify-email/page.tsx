'use client'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle2, Loader2, MailWarning } from 'lucide-react'

type State = { step: 'working' } | { step: 'done'; name: string | null; credits: number } | { step: 'failed'; error: string; retry: boolean }

function Confirm() {
  const token = useSearchParams().get('token') ?? ''
  const [state, setState] = useState<State>({ step: 'working' })

  const confirm = useCallback(async () => {
    setState({ step: 'working' })
    try {
      const res = await fetch('/api/auth/verify-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      const data = await res.json()
      setState(res.ok ? { step: 'done', ...data } : { step: 'failed', error: data.error, retry: res.status !== 400 })
    } catch {
      setState({ step: 'failed', error: 'We could not reach Xcel360. Check your connection and try again.', retry: true })
    }
  }, [token])

  // Confirmed by the page, not by opening the address, so a mail scanner that fetches links does nothing
  useEffect(() => { void confirm() }, [confirm])

  if (state.step === 'working') {
    return <div className="p-10 text-center text-ink-700"><Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-brand-600" />Confirming your email</div>
  }
  if (state.step === 'done') {
    return (
      <div className="p-8 text-center">
        <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-emerald-600" />
        <h1 className="text-2xl font-bold text-ink-900">Your email is confirmed</h1>
        <p className="mt-2 text-sm text-ink-600">
          Thank you{state.name ? `, ${state.name}` : ''}. {state.credits > 0 ? `You have ${state.credits.toLocaleString()} credits to use.` : 'Your account is ready.'}
        </p>
        <Link href="/dashboard/tools" className="btn-primary mt-6 w-full justify-center">Open the writing tools</Link>
        <p className="mt-4 text-xs text-ink-500">Using the phone app? Go back to it now.</p>
      </div>
    )
  }
  return (
    <div className="p-8 text-center">
      <MailWarning className="mx-auto mb-4 h-12 w-12 text-brand-600" />
      <h1 className="text-2xl font-bold text-ink-900">We could not confirm your email</h1>
      <p className="mt-2 text-sm text-ink-600">{state.error}</p>
      {state.retry
        ? <button type="button" onClick={confirm} className="btn-primary mt-6 w-full justify-center">Try again</button>
        : <>
            <p className="mt-2 text-sm text-ink-600">Open your dashboard and choose &quot;Send the link again&quot;.</p>
            <Link href="/dashboard" className="btn-primary mt-6 w-full justify-center">Open my dashboard</Link>
          </>}
    </div>
  )
}

export default function VerifyEmailPage() {
  return <Suspense fallback={<div className="h-64" />}><Confirm /></Suspense>
}
