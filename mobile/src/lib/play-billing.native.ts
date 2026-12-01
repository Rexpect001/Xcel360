import { Platform } from 'react-native'
import {
  finishTransaction, getAvailablePurchases, initConnection, purchaseErrorListener, purchaseUpdatedListener, requestPurchase,
  type Purchase,
} from 'expo-iap'

/** Google Play Billing (Android, Play Store build). play-billing.ts is the web stand-in. */

let connected: Promise<boolean> | null = null
export function connectBilling(): Promise<boolean> {
  if (Platform.OS !== 'android') return Promise.resolve(false)
  connected ??= initConnection().then(() => true).catch((e) => { connected = null; console.warn('[billing] connect failed', e); return false })
  return connected
}

export interface PlayPurchase { productId: string; purchaseToken: string; raw: unknown }

const toPlay = (p: Purchase): PlayPurchase | null => {
  const token = (p as { purchaseToken?: string | null }).purchaseToken
  return token && p.purchaseState === 'purchased' ? { productId: p.productId, purchaseToken: token, raw: p } : null
}

/** Listen for completed and failed purchases (they arrive as events, not return values). */
export function onPurchases(onDone: (p: PlayPurchase) => void, onError: (message: string, cancelled: boolean) => void) {
  const a = purchaseUpdatedListener((p) => { const x = toPlay(p); if (x) onDone(x) })
  const b = purchaseErrorListener((e) => {
    const code = String((e as { code?: string }).code ?? '')
    onError(e.message ?? 'The purchase did not go through.', /cancel/i.test(code))
  })
  return () => { a.remove(); b.remove() }
}

/** Purchases paid for but not yet confirmed by our server (app closed mid-way, network drop). */
export async function unfinishedPurchases(): Promise<PlayPurchase[]> {
  if (!(await connectBilling())) return []
  const list = await getAvailablePurchases().catch(() => [] as Purchase[])
  return list.map(toPlay).filter((x): x is PlayPurchase => !!x)
}

export async function buyWithPlay(productId: string, accountId: string) {
  if (!(await connectBilling())) throw new Error('Google Play is not available on this phone.')
  await requestPurchase({ type: 'in-app', request: { google: { skus: [productId], obfuscatedAccountId: accountId } } })
}

/** Consume after our server has added the credits, so the pack can be bought again. */
export async function finishPlayPurchase(p: PlayPurchase) {
  await finishTransaction({ purchase: p.raw as Purchase, isConsumable: true })
}
