/** Web preview stand-in for play-billing.native.ts: Google Play Billing only exists on Android. */
export interface PlayPurchase { productId: string; purchaseToken: string; raw: unknown }

export function connectBilling(): Promise<boolean> {
  return Promise.resolve(false)
}

export function onPurchases(_onDone: (p: PlayPurchase) => void, _onError: (message: string, cancelled: boolean) => void) {
  return () => {}
}

export async function unfinishedPurchases(): Promise<PlayPurchase[]> {
  return []
}

export async function buyWithPlay(_productId: string, _accountId: string) {
  throw new Error('Purchases are only available in the Android app.')
}

export async function finishPlayPurchase(_p: PlayPurchase) {}

export async function playPrices(_productIds: string[]): Promise<Record<string, string>> {
  return {}
}
