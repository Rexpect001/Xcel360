'use client'
import { useState } from 'react'
import { CheckCircle2, ArrowRight } from 'lucide-react'

/** Android early-access sign-up (feeds the Google Play closed test list). */
export default function EarlyAccessForm({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setState('busy'); setError('')
    try {
      const res = await fetch('/api/mobile/v1/early-access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Something went wrong. Please try again.')
      setState('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setState('error')
    }
  }

  const dark = tone === 'dark'
  if (state === 'done') {
    return (
      <div className={`flex items-start gap-3 rounded-2xl px-5 py-4 ${dark ? 'bg-white/10 text-white' : 'bg-emerald-50 text-emerald-900'}`}>
        <CheckCircle2 className="h-5 w-5 mt-0.5 shrink-0" />
        <p className="text-sm leading-relaxed">
          <strong>You&apos;re on the list.</strong> We&apos;ll email you an invitation to install Xcel360 from Google Play as soon as early access opens.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="w-full max-w-lg">
      <div className={`flex flex-col sm:flex-row gap-2 rounded-2xl p-1.5 ${dark ? 'bg-white/10 ring-1 ring-white/20' : 'bg-white ring-1 ring-surface-200 shadow-sm'}`}>
        <label htmlFor={`ea-${tone}`} className="sr-only">Email of the Google account on your Android phone</label>
        <input
          id={`ea-${tone}`}
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@gmail.com"
          className={`flex-1 min-w-0 rounded-xl bg-transparent px-4 py-3 text-base outline-none ${dark ? 'text-white placeholder:text-brand-200' : 'text-ink-900 placeholder:text-ink-300'}`}
        />
        <button
          type="submit"
          disabled={state === 'busy'}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#e8b84a] hover:bg-[#f0c766] text-ink-950 font-semibold px-5 py-3 transition-colors disabled:opacity-60"
        >
          {state === 'busy' ? 'Joining...' : 'Get early access'} <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      <p className={`mt-2 text-xs ${dark ? 'text-brand-100' : 'text-ink-500'}`}>
        {error ? <span className={dark ? 'text-red-200' : 'text-red-600'}>{error}</span> : 'Use the Google account email on your Android phone. No spam, ever.'}
      </p>
    </form>
  )
}
