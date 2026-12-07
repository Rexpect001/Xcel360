import { Platform } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, post } from '@/lib/api'
import { useAuth } from '@/providers/auth-provider'
import { buyWithPlay, finishPlayPurchase, playPrices, type PlayPurchase } from '@/lib/play-billing'

/**
 * Buying credits. The Play Store build must use Google Play Billing (Play policy for in-app
 * digital goods); the side-loaded APK uses Paystack. EXPO_PUBLIC_BILLING is set per build
 * profile in eas.json ("play" for production, "paystack" for preview).
 */
export const BILLING_METHOD: 'play' | 'paystack' =
  process.env.EXPO_PUBLIC_BILLING === 'play' && Platform.OS === 'android' ? 'play' : 'paystack'

export interface CreditPackOffer {
  id: string; name: string; credits: number; drafts: number; price: string; blurb: string; featured: boolean; playProductId: string | null
  /** Website price before an offer (Paystack only). */
  was?: string | null
  bonusCredits?: number
  /** Offer label, e.g. "Back to school". */
  promo?: string | null
}

export interface BillingInfo {
  packs: CreditPackOffer[]
  suggestion: { packId: string; balance: number; nudge: string | null }
  adFreeUntil: string | null
  adFreeDays: number
  paystack: boolean
  playAccountId: string
}

export function useBilling() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['billing'], queryFn: loadBilling, enabled: status === 'authenticated', staleTime: 60_000 })
}

/**
 * Packs from our server. In the Play Store build only packs with a Play product are shown,
 * at Google's own price (set in Play Console), so the price on the button is what Google charges.
 */
async function loadBilling(): Promise<BillingInfo> {
  const info = await api<BillingInfo>('/billing')
  if (BILLING_METHOD !== 'play') return info
  const sellable = info.packs.filter((p) => p.playProductId)
  const prices = await playPrices(sellable.map((p) => p.playProductId!))
  // Only packs Google Play returned a price for can actually be bought; the rest would fail
  return {
    ...info,
    packs: sellable.filter((p) => prices[p.playProductId!]).map((p) => ({ ...p, price: prices[p.playProductId!], was: null })),
  }
}

export function useRefreshAfterPurchase() {
  const qc = useQueryClient()
  return () => { for (const k of ['me", "billing", "ads']) qc.invalidateQueries({ queryKey: [k] }) }
}

/** Server check of a Play purchase, then consume it. Safe to call again for the same purchase. */
export async function confirmPlayPurchase(p: PlayPurchase): Promise<{ credited: boolean; message: string }> {
  try {
    const r = await api<{ status: 'credited' | 'already'; credits: number }>('/billing/play', post({ productId: p.productId, purchaseToken: p.purchaseToken }))
    await finishPlayPurchase(p).catch(() => {})
    return { credited: true, message: r.status === 'credited' ? `${r.credits} credits added to your balance.` : "These credits are already in your balance." }
  } catch (e) {
    // Not consumed: Play keeps it, and the app retries on the next launch
    return { credited: false, message: e instanceof Error ? e.message : "We received your payment but couldn't add the credits yet. We'll try again automatically." }
  }
}

/**
 * Start a purchase. Play: the result arrives through the BillingProvider listener.
 * Paystack: opens the checkout and resolves when the student returns to the app.
 */
export async function startPurchase(pack: CreditPackOffer, info: BillingInfo): Promise<{ done: boolean; message?: string }> {
  if (BILLING_METHOD === 'play') {
    if (!pack.playProductId) return { done: true, message: "This pack isn't available in the app yet." }
    await buyWithPlay(pack.playProductId, info.playAccountId)
    return { done: false }
  }
  if (!info.paystack) return { done: true, message: "Payments aren't available right now. Please try again later." }
  const { url } = await api<{ url: string }>('/billing/paystack', post({ packId: pack.id }))
  const result = await WebBrowser.openAuthSessionAsync(url, 'xcel360://billing')
  if (result.type !== 'success') return { done: true, message: 'If you paid, your credits will appear within a minute.' }
  const status = new URL(result.url.replace(/^[\w+.-]+:\/\//, 'https://app/')).searchParams.get('status')
  if (status === 'credited' || status === 'already') return { done: true, message: `${pack.credits} credits added to your balance.` }
  if (status === 'failed') return { done: true, message: "The payment didn't go through, and you haven't been charged." }
  return { done: true, message: 'Payment received. Your credits will appear within a minute.' }
}
