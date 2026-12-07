import { useEffect } from 'react'
import { Alert, Platform } from 'react-native'
import { initAds } from '@/lib/ad-sdk'
import { BILLING_METHOD, confirmPlayPurchase, useRefreshAfterPurchase } from '@/lib/billing'
import { connectBilling, onPurchases, unfinishedPurchases } from '@/lib/play-billing'
import { useAuth } from '@/providers/auth-provider'

/**
 * Starts the ad SDK, and (Play build) listens for Google Play purchases: each one is checked
 * by our server, credited once, then consumed. Purchases left unfinished (app closed, network
 * drop) are picked up on the next launch.
 */
export function BillingProvider() {
  const { status } = useAuth()
  const refresh = useRefreshAfterPurchase()

  useEffect(() => {
    if (Platform.OS !== 'web') void initAds()
  }, [])

  useEffect(() => {
    if (BILLING_METHOD !== 'play' || status !== 'authenticated') return
    // Paid-for purchases our server hasn't credited yet (app closed mid-way, network drop)
    const recover = async () => {
      if (!(await connectBilling())) return
      const pending = await unfinishedPurchases()
      for (const p of pending) await confirmPlayPurchase(p)
      if (pending.length) refresh()
    }
    const stop = onPurchases(
      async (p) => {
        const r = await confirmPlayPurchase(p)
        refresh()
        Alert.alert(r.credited ? 'Thank you!' : 'Almost there', r.message)
      },
      (message, cancelled, code) => {
        if (cancelled) return
        Alert.alert('Payment not completed', message)
        if (code === 'already-owned' || code === 'duplicate-purchase') void recover()
      },
    )
    void recover()
    return stop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  return null
}
