import type * as AdsModule from 'react-native-google-mobile-ads'

/** Web preview stand-in for ad-sdk.native.ts: AdMob only exists on phones. */
export function adsLib(): typeof AdsModule | null {
  return null
}

export function initAds(): Promise<boolean> {
  return Promise.resolve(false)
}

export async function adPrivacyOptionsRequired(): Promise<boolean> {
  return false
}

export async function showAdPrivacyOptions(): Promise<void> {}

export async function preloadInterstitial(_unitId: string): Promise<void> {}

export async function showInterstitial(): Promise<boolean> {
  return false
}

export async function showRewarded(_unitId: string, _userId: string, _ticket: string): Promise<'earned' | 'closed' | 'error'> {
  return 'error'
}
