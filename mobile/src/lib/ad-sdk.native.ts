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

let started: Promise<boolean> | null = null
let privacyOptionsRequired = false

/**
 * Start AdMob, after Google's consent message (UMP). Students in the EEA, UK and Switzerland
 * see the consent form set up in AdMob > Privacy & messaging; elsewhere it returns at once.
 * Resolves false when ads may not be requested (no consent, or the SDK failed).
 */
export function initAds(): Promise<boolean> {
  const ads = adsLib()
  if (!ads) return Promise.resolve(false)
  started ??= (async () => {
    let allowed = true
    try {
      const info = await ads.AdsConsent.gatherConsent()
      allowed = info.canRequestAds
      privacyOptionsRequired = info.privacyOptionsRequirementStatus === ads.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED
    } catch (e) {
      // No form configured or no network: Google allows requesting ads when consent isn't required.
      // If it is required and the form failed, canRequestAds() reflects any earlier answer.
      console.warn('[ads] consent check failed', e)
      allowed = await ads.AdsConsent.getConsentInfo().then((i) => i.canRequestAds).catch(() => false)
    }
    if (!allowed) return false
    await ads.default().initialize()
    return true
  })().catch((e) => { console.warn('[ads] init failed', e); return false })
  return started
}

/** True when the student's region needs a "Privacy choices" entry point (show it in Profile). */
export async function adPrivacyOptionsRequired(): Promise<boolean> {
  await initAds()
  return privacyOptionsRequired
}

/** Re-open Google's consent form so the student can change their ad choices. */
export async function showAdPrivacyOptions(): Promise<void> {
  const ads = adsLib()
  if (!ads) return
  await ads.AdsConsent.showPrivacyOptionsForm()
  started = null // their answer may have changed
  await initAds()
}

// Full-screen ads are loaded in advance and shown only if ready at the moment the student
// leaves a scholarship page. Loading on exit and showing seconds later would pop the ad over
// whatever they did next, which AdMob treats as an unexpected interstitial.
type Ready = { ad: AdsModule.InterstitialAd; at: number }
let ready: Ready | null = null
let loading = false
const READY_FOR_MS = 55 * 60_000 // AdMob ads expire after an hour

/** Start loading a full-screen ad if none is ready or loading. */
export async function preloadInterstitial(unitId: string): Promise<void> {
  const ads = adsLib()
  if (!ads || loading || (ready && Date.now() - ready.at < READY_FOR_MS)) return
  if (!(await initAds())) return
  loading = true
  try {
    const ad = ads.InterstitialAd.createForAdRequest(unitId)
    const subs = [
      ad.addAdEventListener(ads.AdEventType.LOADED, () => { loading = false; ready = { ad, at: Date.now() }; subs.forEach((u) => u()) }),
      ad.addAdEventListener(ads.AdEventType.ERROR, () => { loading = false; subs.forEach((u) => u()) }),
    ]
    ad.load()
  } catch {
    loading = false
  }
}

/** Show the preloaded full-screen ad now, or do nothing. Resolves true if it was shown. */
export async function showInterstitial(): Promise<boolean> {
  const ads = adsLib()
  const r = ready
  if (!ads || !r || Date.now() - r.at >= READY_FOR_MS) return false
  ready = null
  return new Promise((resolve) => {
    let finished = false
    const done = (value: boolean) => { if (finished) return; finished = true; subs.forEach((u) => u()); resolve(value) }
    const subs = [
      r.ad.addAdEventListener(ads.AdEventType.CLOSED, () => done(true)),
      r.ad.addAdEventListener(ads.AdEventType.ERROR, () => done(false)),
    ]
    r.ad.show().catch(() => done(false))
  })
}

/**
 * Load and show a rewarded ad. The ticket goes to AdMob as custom data so its server callback
 * can be matched to this reward. Resolves 'earned' only if the student watched to the end.
 */
export async function showRewarded(unitId: string, userId: string, ticket: string): Promise<'earned' | 'closed' | 'error'> {
  const ads = adsLib()
  if (!ads) return 'error'
  if (!(await initAds())) return 'error'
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
