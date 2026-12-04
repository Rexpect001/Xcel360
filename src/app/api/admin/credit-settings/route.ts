export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { logActivity } from '@/lib/activity-logger'
import { DEFAULT_CREDIT_SETTINGS, getCreditSettings, saveCreditSettings } from '@/lib/credit-settings'

/**
 * GET / PUT credit prices, packs, free credits, rewards and the current offer
 * (SiteSetting "credit_settings"). Website and app pick changes up within 30 seconds.
 */
export async function GET() {
  const session = await getAuth()
  if (session?.user.role !== 'ADMIN') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ settings: await getCreditSettings(), defaults: DEFAULT_CREDIT_SETTINGS })
}

export async function PUT(req: NextRequest) {
  const session = await getAuth()
  if (session?.user.role !== 'ADMIN') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const result = await saveCreditSettings(await req.json().catch(() => null))
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  const s = result.settings
  await logActivity({
    userId: session.user.id, userEmail: session.user.email ?? undefined, userRole: session.user.role,
    action: 'UPDATE', resource: 'credit_settings', resourceName: 'Credits & pricing',
    details: `Packs: ${s.packs.map((p) => `${p.name} ${p.credits}cr N${p.priceNaira}${p.active ? '' : ' (off)'}`).join(', ')}; free ${s.freeCredits}; offer ${s.promo.active ? `${s.promo.percentOff}% off +${s.promo.bonusPercent}% credits` : 'off'}`,
    req,
  })
  return NextResponse.json({ settings: s })
}
