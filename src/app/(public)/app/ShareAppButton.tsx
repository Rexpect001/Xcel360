'use client'
import { Share2 } from 'lucide-react'
import { toast } from 'react-hot-toast'

/** Share the app page (phone share sheet where available, else copy the link). */
export default function ShareAppButton({ url }: { url: string }) {
  const text = 'I use Xcel360 to find fully funded scholarships and get deadline reminders on my phone. Get the app:'
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Xcel360 app', text, url })
        return
      }
      await navigator.clipboard.writeText(`${text} ${url}`)
      toast.success('Link copied. Paste it to a friend.')
    } catch {
      /* closed the share sheet */
    }
  }
  return (
    <button
      type="button"
      onClick={share}
      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-brand-200 bg-white text-brand-700 font-semibold py-3 hover:bg-brand-100 transition-colors"
    >
      <Share2 className="h-4 w-4" /> Share the app with a friend
    </button>
  )
}
