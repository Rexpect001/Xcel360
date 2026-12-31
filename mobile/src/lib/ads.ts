import { Platform } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, post } from '@/lib/api'
import { getPref, setPref } from '@/lib/storage'
import { useAuth } from '@/providers/auth-provider'
import { preloadInterstitial, showInterstitial, showRewarded } from '@/lib/ad-sdk'

/**
 * When and where ads appear. The rules live on the server (src/lib/monetization.ts) so they
 * can change without an app update; this file applies them on the phone.
 */
export interface AdConfig {
  enabled: boolean
  showAds: boolean
  adFreeUntil: string | null
  reason: 'purchase' | 'new-user' | null
  units: { banner: string; interstitial: string; rewarded: string; test: boolean }
  feed: { first: number; every: number; minList: number }
  interstitial: { enabled: boolean; baseCooldownSec: number; growth: number; maxPerDay: number; minViews: number }
  rewarded: { enabled: boolean; credits: number; perDay: number; remainingToday: number }
  /** Which banner spots are on (admin switches; older servers omit this = all on). */
  placements?: { homeFeed: boolean; exploreFeed: boolean; detailBanner: boolean }
}

/**
 * Google's test units. The side-loaded APK (EXPO_PUBLIC_ADS_TEST=true in eas.json "preview") always
 * uses these, so testing never counts as clicks on our own live ads (AdMob suspends for that).
 */
const TEST_UNITS = Platform.OS === 'ios'
  ? { banner: 'ca-app-pub-3940256099942544/2435281174', interstitial: 'ca-app-pub-3940256099942544/4411468910', rewarded: 'ca-app-pub-3940256099942544/1712485313' }
  : { banner: 'ca-app-pub-3940256099942544/9214589741', interstitial: 'ca-app-pub-3940256099942544/1033173712', rewarded: 'ca-app-pub-3940256099942544/5224354917' }
const FORCE_TEST_ADS = process.env.EXPO_PUBLIC_ADS_TEST === 'true' || __DEV__

export function useAdConfig() {
  const { status } = useAuth()
  return useQuery({
    queryKey: ['ads', status],
    queryFn: async () => {
      const cfg = await api<AdConfig>(`/ads/config?platform=${Platform.OS === 'ios' ? 'ios' : 'android'}`, {}, { auth: status === 'authenticated' })
      return FORCE_TEST_ADS ? { ...cfg, units: { ...TEST_UNITS, test: true } } : cfg
    },
    enabled: Platform.OS !== 'web' && status !== 'loading',
    staleTime: 10 * 60_000,
  })
}

export type FeedRow<T> = { kind: 'item'; item: T; key: string } | { kind: 'ad'; key: string }

/** Mix ad slots into a list: after item `first`, then every `every` items; none in short lists. */
export function withFeedAds<T extends { id: string }>(items: T[], cfg: AdConfig | undefined, spot: 'homeFeed' | 'exploreFeed' = 'exploreFeed'): FeedRow<T>[] {
  const rows: FeedRow<T>[] = items.map((item) => ({ kind: 'item', item, key: item.id }))
  if (!cfg?.showAds || cfg.placements?.[spot] === false || items.length < cfg.feed.minList) return rows
  const out: FeedRow<T>[] = []
  rows.forEach((row, i) => {
    out.push(row)
    const n = i + 1
    if (n >= cfg.feed.first && (n - cfg.feed.first) % cfg.feed.every === 0) out.push({ kind: 'ad', key: `ad-${n}` })
  })
  return out
}

// ── Full-screen ads at natural breaks ──

let sessionViews = 0
const COUNTER = 'adsInterstitial'

// Today's full-screen ad count, kept in memory (loaded once at launch, saved after each ad).
// Reading and writing storage before showing used to delay the ad by a moment, long enough
// for it to appear under a finger already tapping the next screen (an AdMob invalid click).
type Counter = { day?: string; count?: number; last?: number }
let counter: Counter | null = null
void getPref(COUNTER).then((v) => {
  try {
    counter ??= JSON.parse(v || '{}') as Counter
  } catch {
    counter ??= {}
  }
})

/** Count a scholarship page view this session (full-screen ads wait for a few). */
export function noteListingView() {
  sessionViews++
}

/** Load a full-screen ad ahead of time while the student reads a scholarship page. */
export function prepareInterstitial(cfg: AdConfig | undefined) {
  if (Platform.OS === 'web' || !cfg?.showAds || !cfg.interstitial.enabled) return
  void preloadInterstitial(cfg.units.interstitial).catch(() => {})
}

/**
 * Show a full-screen ad when leaving a scholarship page, if allowed and already loaded
 * (never waits for one: see preloadInterstitial):
 * enough views this session, under the daily cap, and past the cooldown, which grows
 * with each ad seen today: base x (1 + seenToday x growth).
 */
export async function maybeShowInterstitial(cfg: AdConfig | undefined) {
  try {
    if (Platform.OS === 'web' || !cfg?.showAds || !cfg.interstitial.enabled) return
    if (!counter) return // count not loaded yet (first seconds after launch): skip this one
    const rule = cfg.interstitial
    if (sessionViews < rule.minViews) return
    const today = new Date().toDateString()
    const count = counter.day === today ? counter.count ?? 0 : 0
    if (count >= rule.maxPerDay) return
    const cooldownMs = rule.baseCooldownSec * (1 + count * rule.growth) * 1000
    if (counter.last && Date.now() - counter.last < cooldownMs) return
    // Claim the slot before showing, so two quick exits can't both show one
    const before = counter
    counter = { day: today, count: count + 1, last: Date.now() }
    const shown = await showInterstitial()
    if (!shown) counter = before
    void setPref(COUNTER, JSON.stringify(counter))
  } catch {
    // Ads must never break the app
  }
}

// ── Rewarded ads: watch one, earn credits ──

export function useWatchForCredits() {
  const qc = useQueryClient()
  const { user } = useAuth()
  return async (cfg: AdConfig | undefined): Promise<{ ok: true; credits: number; pending?: boolean } | { ok: false; message: string }> => {
    if (!user || !cfg?.rewarded.enabled) return { ok: false, message: 'Sign in to earn credits.' }
    if (cfg.rewarded.remainingToday <= 0) return { ok: false, message: `You've earned today's ${cfg.rewarded.perDay} ad rewards. Come back tomorrow.` }
    try {
      const { ticket } = await api<{ ticket: string }>('/ads/reward/start', post({}))
      const result = await showRewarded(cfg.units.rewarded, user.id, ticket)
      if (result === 'error') return { ok: false, message: 'No ad is available right now. Please try again in a minute.' }
      if (result === 'closed') return { ok: false, message: 'Watch the ad to the end to earn the credits.' }
      const r = await api<{ credits: number; pending?: boolean }>('/ads/reward/claim', post({ ticket }))
      for (const k of ['me', 'ads', 'billing']) qc.invalidateQueries({ queryKey: [k] })
      return { ok: true, credits: r.credits, pending: r.pending }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Could not add your credits. Please try again.' }
    }
  }
}
