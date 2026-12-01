import type * as AdsModule from 'react-native-google-mobile-ads'

/** Web preview stand-in for ad-sdk.native.ts: AdMob only exists on phones. */
export function adsLib(): typeof AdsModule | null {
  return null
}

export function initAds() {
  return Promise.resolve()
}

export async function showInterstitial(_unitId: string): Promise<boolean> {
  return false
}

export async function showRewarded(_unitId: string, _userId: string, _ticket: string): Promise<'earned' | 'closed' | 'error'> {
  return 'error'
}
