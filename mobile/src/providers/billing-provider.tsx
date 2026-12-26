import { useEffect } from 'react'
import { AppState, Platform } from 'react-native'
import { Alert } from '@/components/app-alert'
import { initAds } from '@/lib/ad-sdk'
import { BILLING_METHOD, confirmPlayPurchase, useRefreshAfterPurchase } from '@/lib/billing'
import { connectBilling, onPurchases, unfinishedPurchases } from '@/lib/play-billing'
import { useAuth } from '@/providers/auth-provider'

/**
 * Starts the ad SDK, and (Play build) listens for Google Play purchases: each one is checked
 * by our server, credited once, then consumed. Purchases left unfinished (app closed, network
 * drop) are picked up on launch and whenever the app comes back to the foreground.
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
    // One run at a time, and from the foreground at most once a minute
    let running = false
    let lastRun = 0
    const recover = async () => {
      if (running) return
      running = true
      lastRun = Date.now()
      try {
        if (!(await connectBilling())) return
        const pending = await unfinishedPurchases()
        for (const p of pending) await confirmPlayPurchase(p)
        if (pending.length) refresh()
      } catch {
        // Offline or Play unavailable: the next foreground or launch tries again
      } finally {
        running = false
      }
    }
    // Android keeps the app alive for days, so launch alone isn't enough: a purchase that
    // failed to reach our server must be retried well before Play's 3-day refund.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastRun > 60_000) void recover()
    })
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
    return () => {
      stop()
      appState.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  return null
}
