import { z } from 'zod'
import prisma from '@/lib/prisma'
import { forget, memo } from '@/lib/memo'
import {
  CREDIT_PACKS, FREE_CREDITS, REFERRAL_CREDITS, REFERRAL_MAX_REWARDS, TOOL_CREDITS, type CreditPack,
} from '@/lib/billing'
import type { ToolId } from '@/lib/writing-tools'

/**
 * Credit prices, packs, free credits, rewards and discounts, editable in
 * Admin > Site Settings > Credits & pricing (SiteSetting "credit_settings").
 * The numbers in billing.ts are only the defaults used until an admin saves.
 *
 * Every charge and grant on the server reads from here; pages get the values as props.
 */

const KEY = 'credit_settings'
const CACHE_MS = 30_000

const TOOL_IDS = Object.keys(TOOL_CREDITS) as ToolId[]

const packSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9-]{2,30}$/, 'Pack ids use lowercase letters, numbers and dashes'),
  name: z.string().trim().min(2).max(40),
  credits: z.number().int().min(1).max(100_000),
  /** Website (Paystack) price in Naira. */
  priceNaira: z.number().int().min(100).max(10_000_000),
  blurb: z.string().trim().max(200).default(''),
  featured: z.boolean().default(false),
  active: z.boolean().default(true),
  /** Product id in Play Console (In-app products). Empty = not sold in the Play Store app. */
  playProductId: z.string().trim().regex(/^([a-z0-9][a-z0-9._]{0,98})?$/, 'Play product ids use lowercase letters, numbers, dots and underscores').default(''),
  /** What the pack costs in the Play Store (set in Play Console). Only used for revenue records. */
  playPriceNaira: z.number().int().min(0).max(10_000_000).nullable().default(null),
})

const promoSchema = z.object({
  active: z.boolean().default(false),
  /** Shown on packs, e.g. "Back to school". */
  label: z.string().trim().max(40).default(''),
  /** Percent off the website (Paystack) price. Play Store prices are set in Play Console. */
  percentOff: z.number().int().min(0).max(90).default(0),
  /** Extra credits on every pack, in the app (Play) and on the website. */
  bonusPercent: z.number().int().min(0).max(200).default(0),
  /** ISO date; the promo switches itself off after this. */
  endsAt: z.string().datetime().nullable().default(null),
})

export const creditSettingsSchema = z.object({
  // At least 10: welcome grants of 3 or less mark accounts from before the Nov 2026 pricing
  freeCredits: z.number().int().min(10).max(10_000),
  toolCredits: z.object(Object.fromEntries(TOOL_IDS.map((id) => [id, z.number().int().min(1).max(10_000)])) as Record<ToolId, z.ZodNumber>),
  packs: z.array(packSchema).min(1).max(6)
    .refine((p) => new Set(p.map((x) => x.id)).size === p.length, 'Two packs share an id')
    .refine((p) => p.some((x) => x.active), 'Keep at least one pack on sale')
    .refine((p) => { const ids = p.map((x) => x.playProductId).filter(Boolean); return new Set(ids).size === ids.length }, 'Two packs share a Play product id'),
  referralCredits: z.number().int().min(0).max(10_000),
  referralMaxRewards: z.number().int().min(0).max(1_000),
  adRewardCredits: z.number().int().min(0).max(1_000),
  adRewardsPerDay: z.number().int().min(0).max(20),
  adFreeDays: z.number().int().min(0).max(60),
  promo: promoSchema,
})

export type CreditSettings = z.infer<typeof creditSettingsSchema>
export type PackSetting = z.infer<typeof packSchema>

/** Play product ids already created for the default packs. */
const DEFAULT_PLAY_IDS: Record<string, string> = { starter: 'credits_starter_200', season: 'credits_season_500' }

export const DEFAULT_CREDIT_SETTINGS: CreditSettings = {
  freeCredits: FREE_CREDITS,
  toolCredits: { ...TOOL_CREDITS },
  packs: CREDIT_PACKS.map((p) => ({
    id: p.id, name: p.name, credits: p.credits, priceNaira: p.priceNaira, blurb: p.blurb,
    featured: !!p.featured, active: true, playProductId: DEFAULT_PLAY_IDS[p.id] ?? '', playPriceNaira: null,
  })),
  referralCredits: REFERRAL_CREDITS,
  referralMaxRewards: REFERRAL_MAX_REWARDS,
  adRewardCredits: 10,
  adRewardsPerDay: 3,
  adFreeDays: 7,
  promo: { active: false, label: '', percentOff: 0, bonusPercent: 0, endsAt: null },
}

/** Saved settings merged over the defaults (a tool added later gets its default price). */
function merge(raw: unknown): CreditSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<CreditSettings>
  const merged = {
    ...DEFAULT_CREDIT_SETTINGS,
    ...o,
    toolCredits: { ...DEFAULT_CREDIT_SETTINGS.toolCredits, ...o.toolCredits },
    promo: { ...DEFAULT_CREDIT_SETTINGS.promo, ...o.promo },
  }
  const parsed = creditSettingsSchema.safeParse(merged)
  if (!parsed.success) {
    console.error('[credit-settings] saved settings are invalid; using defaults', parsed.error.issues[0])
    return DEFAULT_CREDIT_SETTINGS
  }
  return parsed.data
}

export function getCreditSettings(): Promise<CreditSettings> {
  return memo(KEY, CACHE_MS, async () => {
    try {
      const row = await prisma.siteSetting.findUnique({ where: { key: KEY } })
      return row ? merge(JSON.parse(row.value)) : DEFAULT_CREDIT_SETTINGS
    } catch (error) {
      console.error('[credit-settings] load failed; using defaults', error)
      return DEFAULT_CREDIT_SETTINGS
    }
  })
}

export async function saveCreditSettings(input: unknown): Promise<{ ok: true; settings: CreditSettings } | { ok: false; error: string }> {
  const parsed = creditSettingsSchema.safeParse(input)
  if (!parsed.success) {
    const i = parsed.error.issues[0]
    return { ok: false, error: i ? `${i.path.join(' > ') || 'Settings'}: ${i.message}` : 'Invalid settings' }
  }
  const value = JSON.stringify(parsed.data)
  await prisma.siteSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } })
  forget(KEY)
  return { ok: true, settings: parsed.data }
}

// ── Reading the settings ────────────────────────────────────────────────────

export function promoIsLive(s: CreditSettings, now = new Date()) {
  const p = s.promo
  return p.active && (p.percentOff > 0 || p.bonusPercent > 0) && (!p.endsAt || new Date(p.endsAt) > now)
}

/** A pack as offered right now, with any discount and bonus applied. */
export interface PackOffer extends CreditPack {
  baseCredits: number
  bonusCredits: number
  /** Website price before the discount, when there is one. */
  wasPriceNaira: number | null
  promoLabel: string | null
  playProductId: string | null
  playPriceNaira: number | null
}

export function toOffer(p: PackSetting, s: CreditSettings): PackOffer {
  const live = promoIsLive(s)
  const bonus = live ? Math.round((p.credits * s.promo.bonusPercent) / 100) : 0
  const off = live ? s.promo.percentOff : 0
  const price = off ? Math.max(100, Math.round((p.priceNaira * (100 - off)) / 100)) : p.priceNaira
  return {
    id: p.id, name: p.name, blurb: p.blurb, featured: p.featured,
    credits: p.credits + bonus, baseCredits: p.credits, bonusCredits: bonus,
    priceNaira: price, wasPriceNaira: off ? p.priceNaira : null,
    promoLabel: live ? (s.promo.label || (off ? `${off}% off` : `+${s.promo.bonusPercent}% credits`)) : null,
    playProductId: p.playProductId || null, playPriceNaira: p.playPriceNaira,
  }
}

/** Packs on sale now, smallest first. */
export async function packOffers(): Promise<PackOffer[]> {
  const s = await getCreditSettings()
  return s.packs.filter((p) => p.active).map((p) => toOffer(p, s)).sort((a, b) => a.credits - b.credits)
}

export async function findOffer(id: unknown): Promise<PackOffer | null> {
  if (typeof id !== 'string') return null
  return (await packOffers()).find((p) => p.id === id) ?? null
}

/** A Play purchase is honoured even if the pack was taken off sale after it was bought. */
export async function offerForPlayProduct(productId: string): Promise<PackOffer | null> {
  const s = await getCreditSettings()
  const p = s.packs.find((x) => x.playProductId === productId)
  return p ? toOffer(p, s) : null
}

export async function toolCost(toolId: ToolId): Promise<number> {
  const s = await getCreditSettings()
  return s.toolCredits[toolId] ?? TOOL_CREDITS[toolId]
}

/** Values the pages show; passed to client components as props. */
export interface CreditDisplay {
  freeCredits: number
  minToolCredits: number
  referralCredits: number
  toolCredits: Record<ToolId, number>
}

export async function creditDisplay(): Promise<CreditDisplay> {
  const s = await getCreditSettings()
  return {
    freeCredits: s.freeCredits,
    minToolCredits: Math.min(...Object.values(s.toolCredits)),
    referralCredits: s.referralCredits,
    toolCredits: s.toolCredits,
  }
}
