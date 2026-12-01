import type * as AdsModule from 'react-native-google-mobile-ads'

/**
 * Thin wrapper over Google AdMob (phones only; ad-sdk.ts is the web stand-in).
 * The SDK is loaded lazily and inside try/catch: if it fails on a device, ads switch
 * off instead of crashing the app at launch.
 */
let lib: typeof AdsModule | null | undefined
export function adsLib(): typeof AdsModule | null {
  if (lib !== undefined) return lib
  try {
    lib = require('react-native-google-mobile-ads') as typeof AdsModule
  } catch (e) {
    console.warn('[ads] SDK unavailable', e)
    lib = null
  }
  return lib
}

let started: Promise<unknown> | null = null
export function initAds() {
  const ads = adsLib()
  if (!ads) return Promise.resolve()
  started ??= Promise.resolve().then(() => ads.default().initialize()).catch((e) => console.warn('[ads] init failed', e))
  return started
}

/** Load and show one full-screen ad. Resolves true if it was shown. */
export async function showInterstitial(unitId: string): Promise<boolean> {
  const ads = adsLib()
  if (!ads) return false
  await initAds()
  return new Promise((resolve) => {
    try {
      const ad = ads.InterstitialAd.createForAdRequest(unitId)
      let shown = false
      let finished = false
      const done = (value: boolean) => { if (finished) return; finished = true; subs.forEach((u) => u()); resolve(value) }
      const subs = [
        ad.addAdEventListener(ads.AdEventType.LOADED, () => { shown = true; ad.show().catch(() => done(false)) }),
        ad.addAdEventListener(ads.AdEventType.CLOSED, () => done(shown)),
        ad.addAdEventListener(ads.AdEventType.ERROR, () => done(false)),
      ]
      ad.load()
      // Never keep the student waiting on a slow ad
      setTimeout(() => { if (!shown) done(false) }, 8000)
    } catch {
      resolve(false)
    }
  })
}

/**
 * Load and show a rewarded ad. The ticket goes to AdMob as custom data so its server callback
 * can be matched to this reward. Resolves 'earned' only if the student watched to the end.
 */
export async function showRewarded(unitId: string, userId: string, ticket: string): Promise<'earned' | 'closed' | 'error'> {
  const ads = adsLib()
  if (!ads) return 'error'
  await initAds()
  return new Promise((resolve) => {
    try {
      const ad = ads.RewardedAd.createForAdRequest(unitId, { serverSideVerificationOptions: { userId, customData: ticket } })
      let earned = false
      let loaded = false
      let finished = false
      const done = (value: 'earned' | 'closed' | 'error') => { if (finished) return; finished = true; subs.forEach((u) => u()); resolve(value) }
      const subs = [
        ad.addAdEventListener(ads.RewardedAdEventType.LOADED, () => { loaded = true; ad.show().catch(() => done('error')) }),
        ad.addAdEventListener(ads.RewardedAdEventType.EARNED_REWARD, () => { earned = true }),
        ad.addAdEventListener(ads.AdEventType.CLOSED, () => done(earned ? 'earned' : 'closed')),
        ad.addAdEventListener(ads.AdEventType.ERROR, () => done('error')),
      ]
      ad.load()
      setTimeout(() => { if (!loaded) done('error') }, 15000)
    } catch {
      resolve('error')
    }
  })
}
