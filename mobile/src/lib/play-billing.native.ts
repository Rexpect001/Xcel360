import { Platform } from 'react-native'
import type * as IapModule from 'expo-iap'
import type { Purchase } from 'expo-iap'

/**
 * Google Play Billing (Android, Play Store build). play-billing.ts is the web stand-in.
 * The library is loaded lazily inside try/catch, so a billing problem on a device turns
 * purchases off instead of crashing the app at launch.
 */
let lib: typeof IapModule | null | undefined
function iap(): typeof IapModule | null {
  if (lib !== undefined) return lib
  try {
    lib = require('expo-iap') as typeof IapModule
  } catch (e) {
    console.warn('[billing] expo-iap unavailable', e)
    lib = null
  }
  return lib
}

let connected: Promise<boolean> | null = null
export function connectBilling(): Promise<boolean> {
  if (Platform.OS !== 'android') return Promise.resolve(false)
  const m = iap()
  if (!m) return Promise.resolve(false)
  connected ??= m.initConnection().then(() => true).catch((e) => { connected = null; console.warn('[billing] connect failed', e); return false })
  return connected
}

export interface PlayPurchase { productId: string; purchaseToken: string; raw: unknown }

const toPlay = (p: Purchase): PlayPurchase | null => {
  const token = (p as { purchaseToken?: string | null }).purchaseToken
  return token && p.purchaseState === 'purchased' ? { productId: p.productId, purchaseToken: token, raw: p } : null
}

/** Plain-language message for a Google Play billing error code. */
export function playErrorMessage(code: string): string {
  switch (code) {
    case 'item-unavailable':
    case 'sku-not-found':
    case 'sku-offer-mismatch':
      return "This credit pack isn't available on Google Play right now. Please try again later."
    case 'billing-unavailable':
    case 'iap-not-available':
    case 'feature-not-supported':
      return "Google Play can't take payments on this phone. Install Xcel360 from Google Play and sign in to the Play Store, then try again."
    case 'network-error':
    case 'service-timeout':
    case 'service-disconnected':
    case 'service-error':
    case 'connection-closed':
    case 'remote-error':
      return "We couldn't reach Google Play. Check your internet connection and try again."
    case 'pending':
    case 'deferred-payment':
      return 'Your payment is pending. Your credits will be added once Google Play confirms it.'
    case 'already-owned':
    case 'duplicate-purchase':
      return "You already paid for this pack. We're adding the credits to your account now."
    case 'developer-error':
      return 'Something went wrong on our side. Please try again later.'
    default:
      return "The payment didn't go through, and you haven't been charged. Please try again."
  }
}

/** Listen for completed and failed purchases (they arrive as events, not return values). */
export function onPurchases(onDone: (p: PlayPurchase) => void, onError: (message: string, cancelled: boolean, code: string) => void) {
  const m = iap()
  if (!m) return () => {}
  const a = m.purchaseUpdatedListener((p) => { const x = toPlay(p); if (x) onDone(x) })
  const b = m.purchaseErrorListener((e) => {
    const code = String((e as { code?: string }).code ?? "").toLowerCase()
    console.warn('[billing] purchase error', code, e.message)
    onError(playErrorMessage(code), /cancel/.test(code), code)
  })
  return () => { a.remove(); b.remove() }
}

/** Purchases paid for but not yet confirmed by our server (app closed mid-way, network drop). */
export async function unfinishedPurchases(): Promise<PlayPurchase[]> {
  if (!(await connectBilling())) return []
  const list = await iap()!.getAvailablePurchases().catch(() => [] as Purchase[])
  return list.map(toPlay).filter((x): x is PlayPurchase => !!x)
}

export async function buyWithPlay(productId: string, accountId: string) {
  if (!(await connectBilling())) throw new Error('Google Play is not available on this phone.')
  await iap()!.requestPurchase({ type: 'in-app', request: { google: { skus: [productId], obfuscatedAccountId: accountId } } })
}

/** Google's own price for each product (in the student's currency), keyed by product id. */
export async function playPrices(productIds: string[]): Promise<Record<string, string>> {
  if (!productIds.length || !(await connectBilling())) return {}
  try {
    const list = (await iap()!.fetchProducts({ skus: productIds, type: 'in-app' })) as unknown as { id?: string; productId?: string; displayPrice?: string }[] | null
    const out: Record<string, string> = {}
    for (const p of list ?? []) {
      const id = p.id ?? p.productId
      if (id && p.displayPrice) out[id] = p.displayPrice
    }
    return out
  } catch (e) {
    console.warn('[billing] could not load Play prices', e)
    return {}
  }
}

/** Consume after our server has added the credits, so the pack can be bought again. */
export async function finishPlayPurchase(p: PlayPurchase) {
  await iap()?.finishTransaction({ purchase: p.raw as Purchase, isConsumable: true })
}
