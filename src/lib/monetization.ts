import { createHash, createSign, createVerify, randomBytes } from 'crypto'
import { Prisma } from '@prisma/client'
import { SignJWT, jwtVerify } from 'jose'
import prisma from '@/lib/prisma'
import { CREDITS_PER_USE } from '@/lib/billing'
import { getCreditSettings, offerForPlayProduct, packOffers, type PackOffer } from '@/lib/credit-settings'
import { ensureWallet, getBalance } from '@/lib/credits'
import { logActivity } from '@/lib/activity-logger'

/**
 * Ads and payments for the mobile app.
 *
 * ADS
 *  - Never on sign-in/up, Notifications, while a draft is generating, or in a student's first 2 days.
 *  - In-feed banners (Home matches, Explore, topic lists): after card 4, then every 8 cards; none in lists shorter than 6.
 *  - One banner on a scholarship page, below the details (never above them).
 *  - Full-screen ads only at a natural break (leaving a scholarship page):
 *      cooldown = base x (1 + adsSeenToday x growth), max per day, only after N views this session.
 *  - Credit buyers see no banners or full-screen ads for a few days after a purchase.
 *  - Rewarded ads: watch one, get credits, a few times a day (opt-in, also for buyers).
 *  Reward size, daily cap and ad-free days are set in Admin > Site Settings > Credits & pricing.
 *  Settings can be overridden without an app update via SiteSetting "mobile_ads" (JSON).
 *
 * PAYMENTS
 *  - Play Store app: Google Play Billing (required for in-app digital goods), verified on the server.
 *  - Website and side-loaded APK: Paystack (verified by webhook / re-check).
 *  - Every credit grant is keyed by a unique reference, so retries never pay out twice.
 */

const DAY = 864e5

/** Google's public test units: safe to ship until the real AdMob units exist. */
const TEST_UNITS = {
  android: {
    banner: 'ca-app-pub-3940256099942544/9214589741',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  },
  ios: {
    banner: 'ca-app-pub-3940256099942544/2435281174',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
  },
}

export interface AdSettings {
  enabled: boolean
  feed: { first: number; every: number; minList: number }
  interstitial: { enabled: boolean; baseCooldownSec: number; growth: number; maxPerDay: number; minViews: number }
  graceDays: number
  /** Banner spots in the app, each switchable from Admin > Site Settings. */
  placements: { homeFeed: boolean; exploreFeed: boolean; detailBanner: boolean }
}

export const DEFAULT_AD_SETTINGS: AdSettings = {
  enabled: true,
  feed: { first: 4, every: 8, minList: 6 },
  interstitial: { enabled: true, baseCooldownSec: 180, growth: 0.5, maxPerDay: 4, minViews: 3 },
  graceDays: 2,
  placements: { homeFeed: true, exploreFeed: true, detailBanner: true },
}

export async function loadAdSettings(): Promise<AdSettings> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: 'mobile_ads' } })
    if (!row) return DEFAULT_AD_SETTINGS
    const o = JSON.parse(row.value) as Partial<AdSettings>
    return {
      ...DEFAULT_AD_SETTINGS,
      ...o,
      feed: { ...DEFAULT_AD_SETTINGS.feed, ...o.feed },
      interstitial: { ...DEFAULT_AD_SETTINGS.interstitial, ...o.interstitial },
      placements: { ...DEFAULT_AD_SETTINGS.placements, ...o.placements },
    }
  } catch {
    return DEFAULT_AD_SETTINGS
  }
}

/** Xcel360's live AdMob units (publisher pub-7270136170155691). Not secret: they ship inside the app. */
const LIVE_UNITS: Partial<Record<'android' | 'ios', { banner: string; interstitial: string; rewarded: string }>> = {
  android: {
    banner: 'ca-app-pub-7270136170155691/7835731059',
    interstitial: 'ca-app-pub-7270136170155691/2905296014',
    rewarded: 'ca-app-pub-7270136170155691/2867309553',
  },
}

/** Live units where they exist (env vars override), Google's test units otherwise (e.g. iOS for now). */
function adUnits(platform: 'android' | 'ios') {
  const env = (k: string) => process.env[`ADMOB_${platform.toUpperCase()}_${k}`]
  const live = LIVE_UNITS[platform]
  const t = TEST_UNITS[platform]
  return {
    banner: env('BANNER') || live?.banner || t.banner,
    interstitial: env('INTERSTITIAL') || live?.interstitial || t.interstitial,
    rewarded: env('REWARDED') || live?.rewarded || t.rewarded,
    test: !live && !env('BANNER'),
  }
}

/** Start of today in Lagos time (WAT, UTC+1), for daily caps. */
function startOfDayWAT(now = new Date()) {
  const wat = new Date(now.getTime() + 3600e3)
  return new Date(Date.UTC(wat.getUTCFullYear(), wat.getUTCMonth(), wat.getUTCDate()) - 3600e3)
}

export async function adFreeUntil(userId: string): Promise<Date | null> {
  const { adFreeDays } = await getCreditSettings()
  if (adFreeDays <= 0) return null
  const last = await prisma.payment.findFirst({
    where: { userId, status: 'SUCCESS' },
    orderBy: { paidAt: 'desc' },
    select: { paidAt: true, createdAt: true },
  })
  if (!last) return null
  const until = new Date((last.paidAt ?? last.createdAt).getTime() + adFreeDays * DAY)
  return until > new Date() ? until : null
}

export async function rewardsToday(userId: string) {
  return prisma.creditEntry.count({ where: { userId, reason: 'AD_REWARD', createdAt: { gte: startOfDayWAT() } } })
}

/** Everything the app needs to decide where ads go. Guests get ads without the new-user grace. */
export async function adConfigFor(user: { id: string; createdAt: Date } | null, platform: 'android' | 'ios') {
  const [settings, credit] = await Promise.all([loadAdSettings(), getCreditSettings()])
  const [freeUntil, used] = user ? await Promise.all([adFreeUntil(user.id), rewardsToday(user.id)]) : [null, 0]
  const inGrace = !!user && Date.now() - user.createdAt.getTime() < settings.graceDays * DAY
  return {
    enabled: settings.enabled,
    units: adUnits(platform),
    // Banners and full-screen ads; rewarded ads stay available (the student chooses them)
    showAds: settings.enabled && !freeUntil && !inGrace,
    adFreeUntil: freeUntil?.toISOString() ?? null,
    reason: freeUntil ? 'purchase' : inGrace ? 'new-user' : null,
    feed: settings.feed,
    interstitial: settings.interstitial,
    placements: settings.placements,
    rewarded: {
      enabled: settings.enabled && !!user && credit.adRewardCredits > 0 && credit.adRewardsPerDay > 0,
      credits: credit.adRewardCredits,
      perDay: credit.adRewardsPerDay,
      remainingToday: Math.max(0, credit.adRewardsPerDay - used),
    },
  }
}

// ── Rewarded ads ────────────────────────────────────────────────────────────

const secret = () => new TextEncoder().encode(process.env.NEXTAUTH_SECRET ?? '')

/** Before showing a rewarded ad: a 15-minute ticket the reward is claimed against (also sent to AdMob as custom data). */
export async function startReward(userId: string): Promise<{ ticket: string; nonce: string } | { error: string }> {
  const { adRewardCredits, adRewardsPerDay } = await getCreditSettings()
  if (adRewardCredits <= 0 || adRewardsPerDay <= 0) return { error: 'Ad rewards are paused right now.' }
  if ((await rewardsToday(userId)) >= adRewardsPerDay) return { error: `You've earned today's ${adRewardsPerDay} ad rewards. Come back tomorrow.` }
  const nonce = randomBytes(12).toString('base64url')
  const ticket = await new SignJWT({ kind: 'ad_reward', nonce })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuer('xcel360-mobile').setIssuedAt().setExpirationTime('15m')
    .sign(secret())
  return { ticket, nonce }
}

/**
 * Add the reward credits once per ticket, within the daily cap. Called by the app after
 * EARNED_REWARD, or by AdMob's server-side verification callback; whichever comes first wins.
 */
export async function grantAdReward(userId: string, nonce: string, via: 'app' | 'ssv'): Promise<{ ok: true; credits: number; balance: number } | { ok: false; error: string }> {
  await ensureWallet(userId)
  const { adRewardCredits: amount, adRewardsPerDay: perDay } = await getCreditSettings()
  if (amount <= 0) return { ok: false, error: 'Ad rewards are paused right now.' }
  const reference = `adreward:${nonce}`
  try {
    const granted = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'adreward:' + userId}, 0))::text AS locked`
      if (await tx.creditEntry.findUnique({ where: { reference }, select: { id: true } })) return 'already' as const
      const used = await tx.creditEntry.count({ where: { userId, reason: 'AD_REWARD', createdAt: { gte: startOfDayWAT() } } })
      if (used >= perDay) return 'cap' as const
      await tx.creditEntry.create({ data: { userId, delta: amount, reason: 'AD_REWARD', reference, note: `Watched an ad (${via})` } })
      return 'granted' as const
    })
    if (granted === 'cap') return { ok: false, error: `You've earned today's ${perDay} ad rewards. Come back tomorrow.` }
    if (granted === 'granted') {
      await logActivity({ userId, action: 'AD_REWARD', resource: 'credits', resourceName: `+${amount} credits`, details: `Rewarded ad (${via === 'ssv' ? 'verified by AdMob' : 'app'})`, source: 'app' })
    }
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
  }
  return { ok: true, credits: amount, balance: await getBalance(userId) }
}

export async function readRewardTicket(ticket: string, userId: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(ticket, secret(), { issuer: 'xcel360-mobile' })
    return payload.kind === 'ad_reward' && payload.sub === userId && typeof payload.nonce === 'string' ? payload.nonce : null
  } catch {
    return null
  }
}

/** When true, only AdMob's server callback may grant rewards (turn on once SSV is set up in AdMob). */
export const requireAdmobSsv = () => process.env.ADMOB_REQUIRE_SSV === 'true'

let ssvKeys: { at: number; keys: Map<string, string> } | null = null
async function admobKeys() {
  if (ssvKeys && Date.now() - ssvKeys.at < 12 * 3600e3) return ssvKeys.keys
  const res = await fetch('https://www.gstatic.com/admob/reward/verifier-keys.json')
  const json = (await res.json()) as { keys: { keyId: number | string; pem: string }[] }
  ssvKeys = { at: Date.now(), keys: new Map(json.keys.map((k) => [String(k.keyId), k.pem])) }
  return ssvKeys.keys
}

/** Verify AdMob's server-side verification callback (ECDSA over the query string before &signature=). */
export async function verifyAdmobSsv(rawQuery: string): Promise<URLSearchParams | null> {
  const query = rawQuery.replace(/^\?/, '')
  const sigAt = query.indexOf('&signature=')
  if (sigAt < 0) return null
  const message = query.slice(0, sigAt)
  const params = new URLSearchParams(query)
  const signature = params.get('signature')
  const keyId = params.get('key_id')
  if (!signature || !keyId) return null
  const pem = (await admobKeys()).get(keyId)
  if (!pem) return null
  const verifier = createVerify('SHA256')
  verifier.update(message)
  return verifier.verify(pem, Buffer.from(signature, 'base64url')) ? params : null
}

// ── Pack suggestion ─────────────────────────────────────────────────────────

/**
 * Suggest the pack that covers the next month: max(average daily spend x 30, one draft per
 * saved deadline in the next 14 days), cheapest pack that covers it. Also says whether to nudge.
 */
export async function suggestPack(userId: string) {
  const since = new Date(Date.now() - 14 * DAY)
  const [spent, upcoming, balance] = await Promise.all([
    prisma.creditEntry.aggregate({ where: { userId, delta: { lt: 0 }, createdAt: { gte: since } }, _sum: { delta: true } }),
    prisma.savedOpportunity.findMany({
      where: { userId, opportunity: { status: 'OPEN', deadline: { gt: new Date(), lte: new Date(Date.now() + 14 * DAY) } } },
      select: { opportunity: { select: { title: true, deadline: true } } },
      orderBy: { opportunity: { deadline: 'asc' } },
    }),
    getBalance(userId),
  ])
  const dailyUse = Math.abs(spent._sum.delta ?? 0) / 14
  const target = Math.max(Math.round(dailyUse * 30), upcoming.length * CREDITS_PER_USE)
  const packs = await packOffers()
  const pack: PackOffer = packs.find((p) => p.credits >= target - balance) ?? packs[packs.length - 1]
  const soonest = upcoming[0]?.opportunity
  const low = balance < CREDITS_PER_USE * 2
  const days = soonest?.deadline ? Math.max(1, Math.ceil((soonest.deadline.getTime() - Date.now()) / DAY)) : null
  return {
    packId: pack.id,
    balance,
    nudge: low && !!soonest
      ? `You have ${Math.floor(balance / CREDITS_PER_USE)} draft${balance >= 2 * CREDITS_PER_USE || balance < CREDITS_PER_USE ? 's' : ''} left and "${soonest.title}" closes in ${days} day${days === 1 ? '' : 's'}.`
      : low ? 'You are running low on credits.' : null,
  }
}

// ── Google Play Billing ─────────────────────────────────────────────────────

// Play Console in-app product ids are set per pack in Admin > Site Settings > Credits & pricing.
const PACKAGE_NAME = 'com.thexcel360.app'

/** Payment.channel for licence-tester purchases. They add credits but are never income. */
export const PLAY_TEST_CHANNEL = 'google_play_test'

/** The account id sent with a Play purchase, so a purchase can't be claimed by another user. */
export const playAccountId = (userId: string) => createHash('sha256').update(`xcel360:${userId}`).digest('hex').slice(0, 64)

let playToken: { token: string; exp: number } | null = null
export async function googlePlayAccessToken(): Promise<string | null> {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
  if (!raw) return null
  if (playToken && playToken.exp > Date.now() + 60e3) return playToken.token
  const sa = JSON.parse(raw) as { client_email: string; private_key: string; token_uri?: string }
  const now = Math.floor(Date.now() / 1000)
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: sa.token_uri ?? 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`
  const signer = createSign('RSA-SHA256')
  signer.update(unsigned)
  const assertion = `${unsigned}.${signer.sign(sa.private_key).toString('base64url')}`
  const res = await fetch(sa.token_uri ?? 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null
  if (!json?.access_token) return null
  playToken = { token: json.access_token, exp: Date.now() + (json.expires_in ?? 3600) * 1000 }
  return playToken.token
}

export type PlayVerifyResult =
  | { ok: true; status: 'credited' | 'already'; credits: number; balance: number }
  | { ok: false; status: 'pending' | 'invalid' | 'not-configured' | 'error'; error: string }

/**
 * Check a Play purchase with Google before adding credits: it must be purchased (not pending
 * or refunded), for one of our products, and made by this user (obfuscated account id).
 */
export async function verifyPlayPurchase(userId: string, productId: string, purchaseToken: string): Promise<PlayVerifyResult> {
  const pack = await offerForPlayProduct(productId)
  if (!pack) return { ok: false, status: 'invalid', error: 'Unknown product.' }
  const token = await googlePlayAccessToken()
  if (!token) return { ok: false, status: 'not-configured', error: 'Payments are not set up yet. Please try again later.' }

  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 404 || res.status === 400) return { ok: false, status: 'invalid', error: 'This purchase could not be found.' }
  if (!res.ok) return { ok: false, status: 'error', error: 'Could not reach Google Play. Your purchase is safe; we will retry.' }
  const p = (await res.json()) as { purchaseState?: number; consumptionState?: number; orderId?: string; obfuscatedExternalAccountId?: string; purchaseTimeMillis?: string; regionCode?: string; purchaseType?: number }

  if (p.purchaseState === 2) return { ok: false, status: 'pending', error: 'Your payment is still pending. Credits arrive when it completes.' }
  if (p.purchaseState !== 0) return { ok: false, status: 'invalid', error: 'This purchase was cancelled or refunded.' }
  // The app always sends this account id with a purchase; without it a purchase token
  // could be claimed by any signed-in account, so a missing id is refused too.
  if (p.obfuscatedExternalAccountId !== playAccountId(userId)) {
    return { ok: false, status: 'invalid', error: 'This purchase belongs to another account.' }
  }
  // After the credits are recorded (now or before), consume it on Google's side too, so Play
  // never auto-refunds it after 3 days if the app's own finish step fails.
  const consume = () => (p.consumptionState === 1 ? Promise.resolve() : consumePlayPurchase(token, productId, purchaseToken))

  // Google sets purchaseType 0 for licence testers: credits are added but no money is paid
  const isTest = p.purchaseType === 0
  const orderId = p.orderId ?? createHash('sha256').update(purchaseToken).digest('hex').slice(0, 40)
  const reference = `play:${orderId}`
  await ensureWallet(userId)
  const existing = await prisma.payment.findUnique({ where: { reference }, select: { id: true } })
  if (!existing) {
    try {
      await prisma.$transaction([
        prisma.payment.create({
          data: {
            userId, provider: 'google_play', reference, packId: pack.id, credits: pack.credits,
            amount: (pack.playPriceNaira ?? pack.priceNaira) * 100, currency: 'NGN', status: 'SUCCESS', channel: isTest ? PLAY_TEST_CHANNEL : 'google_play',
            paidAt: p.purchaseTimeMillis ? new Date(Number(p.purchaseTimeMillis)) : new Date(),
          },
        }),
        prisma.creditEntry.create({ data: { userId, delta: pack.credits, reason: 'PURCHASE', reference, note: `${pack.credits} credits (${pack.id}, Google Play${pack.bonusCredits ? `, incl. ${pack.bonusCredits} bonus` : ''}${isTest ? ', test' : ''})` } }),
      ])
      await logActivity({ userId, action: 'PURCHASE', resource: 'credits', resourceName: `${pack.name} (${pack.credits} credits)`, details: `Google Play ${isTest ? 'test ' : ''}order ${orderId}`, source: 'app' })
      await consume()
      return { ok: true, status: 'credited', credits: pack.credits, balance: await getBalance(userId) }
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
    }
  }
  await consume()
  return { ok: true, status: 'already', credits: pack.credits, balance: await getBalance(userId) }
}

/**
 * Consume a Play purchase from the server. Consuming also acknowledges it, which is what stops
 * Google refunding it after 3 days. Failure is only logged: the credits are already recorded,
 * and the app's finish step and the next check retry it.
 */
async function consumePlayPurchase(accessToken: string, productId: string, purchaseToken: string) {
  try {
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:consume`
    const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) console.error('[play] consume failed', res.status, (await res.text().catch(() => '')).slice(0, 200))
  } catch (error) {
    console.error('[play] consume failed', error)
  }
}
