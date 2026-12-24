'use client'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle, XCircle, Mail } from 'lucide-react'

export default function UnsubscribeContent() {
  const params = useSearchParams()
  const email = params.get('email')
  const token = params.get('token')
  const [result, setResult] = useState<'success' | 'invalid' | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const status = result ?? params.get('status')

  // Email footers link here with the address and token. A button, not an automatic
  // request, so mail scanners that open links cannot unsubscribe anyone.
  async function confirm() {
    setBusy(true)
    setFailed(false)
    try {
      const query = new URLSearchParams({ email: email ?? '', token: token ?? '' })
      const res = await fetch(`/api/unsubscribe?${query}`, { method: 'POST' })
      if (res.ok) setResult('success')
      else if (res.status === 400) setResult('invalid')
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  if (!status && email && token) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-white rounded-2xl shadow-sm border border-gray-100 p-10">
        <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-5">
          <Mail className="h-8 w-8 text-gray-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Unsubscribe from Xcel360 emails?</h1>
        <p className="text-gray-500 mb-6">
          We&apos;ll stop sending emails to <span className="font-medium text-gray-700 break-all">{email}</span>.
        </p>
        <button
          type="button"
          onClick={confirm}
          disabled={busy}
          className="inline-flex items-center justify-center rounded-lg bg-brand-700 px-6 py-3 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
        >
          {busy ? 'Unsubscribing…' : 'Unsubscribe'}
        </button>
        {failed && <p role="alert" className="mt-4 text-sm text-red-600">Something went wrong. Please try again.</p>}
      </div>
    </div>
  )

  if (status === 'success') return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-white rounded-2xl shadow-sm border border-gray-100 p-10">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5">
          <CheckCircle className="h-8 w-8 text-green-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">You&apos;ve been unsubscribed</h1>
        <p className="text-gray-500 mb-6">
          You won&apos;t receive any more emails from Xcel360. We&apos;re sorry to see you go.
        </p>
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-brand-700 font-medium hover:text-brand-800">
          <Mail className="h-4 w-4" /> Back to Xcel360
        </Link>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-white rounded-2xl shadow-sm border border-gray-100 p-10">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-5">
          <XCircle className="h-8 w-8 text-red-500" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Invalid link</h1>
        <p className="text-gray-500 mb-6">
          This unsubscribe link is invalid or has expired. Please use the link from your email.
        </p>
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-brand-700 font-medium hover:text-brand-800">
          Back to Xcel360
        </Link>
      </div>
    </div>
  )
}
