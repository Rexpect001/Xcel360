import mobileAds, { AdEventType, InterstitialAd, RewardedAd, RewardedAdEventType } from 'react-native-google-mobile-ads'

/** Thin wrapper over Google AdMob (phones only; ad-sdk.ts is the web stand-in). */

let started: Promise<unknown> | null = null
export function initAds() {
  started ??= mobileAds().initialize().catch((e) => console.warn('[ads] init failed', e))
  return started
}

/** Load and show one full-screen ad. Resolves true if it was shown. */
export async function showInterstitial(unitId: string): Promise<boolean> {
  await initAds()
  return new Promise((resolve) => {
    const ad = InterstitialAd.createForAdRequest(unitId, { requestNonPersonalizedAdsOnly: false })
    let shown = false
    const done = (value: boolean) => { subs.forEach((u) => u()); resolve(value) }
    const subs = [
      ad.addAdEventListener(AdEventType.LOADED, () => { shown = true; ad.show().catch(() => done(false)) }),
      ad.addAdEventListener(AdEventType.CLOSED, () => done(shown)),
      ad.addAdEventListener(AdEventType.ERROR, () => done(false)),
    ]
    ad.load()
    // Never keep the student waiting on a slow ad
    setTimeout(() => { if (!shown) done(false) }, 8000)
  })
}

/**
 * Load and show a rewarded ad. The ticket goes to AdMob as custom data so its server callback
 * can be matched to this reward. Resolves 'earned' only if the student watched to the end.
 */
export async function showRewarded(unitId: string, userId: string, ticket: string): Promise<'earned' | 'closed' | 'error'> {
  await initAds()
  return new Promise((resolve) => {
    const ad = RewardedAd.createForAdRequest(unitId, { serverSideVerificationOptions: { userId, customData: ticket } })
    let earned = false
    let loaded = false
    const done = (value: 'earned' | 'closed' | 'error') => { subs.forEach((u) => u()); resolve(value) }
    const subs = [
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => { loaded = true; ad.show().catch(() => done('error')) }),
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earned = true }),
      ad.addAdEventListener(AdEventType.CLOSED, () => done(earned ? 'earned' : 'closed')),
      ad.addAdEventListener(AdEventType.ERROR, () => done('error')),
    ]
    ad.load()
    setTimeout(() => { if (!loaded) done('error') }, 15000)
  })
}
