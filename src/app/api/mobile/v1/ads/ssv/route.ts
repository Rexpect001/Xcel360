export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import { grantAdReward, readRewardTicket, verifyAdmobSsv } from '@/lib/monetization'

/**
 * AdMob server-side verification callback for rewarded ads. Set this URL on the rewarded
 * ad unit in AdMob: https://thexcel360.com/api/mobile/v1/ads/ssv
 * AdMob signs every call; unsigned or tampered calls are ignored.
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const params = await verifyAdmobSsv(url.search).catch(() => null)
  if (!params) return new NextResponse('invalid signature', { status: 400 })
  const userId = params.get('user_id')
  const ticket = params.get('custom_data')
  // AdMob's console "verify URL" test has no user: answer OK so it can be saved
  if (!userId || !ticket) return new NextResponse('ok')
  const nonce = await readRewardTicket(ticket, userId)
  if (!nonce) return new NextResponse('expired')
  await grantAdReward(userId, nonce, 'ssv')
  return new NextResponse('ok')
}
