import { NextResponse } from 'next/server'

// Serves /app-ads.txt for Google AdMob (the Xcel360 mobile app). AdMob checks this file on the
// developer website listed in the Play Store to confirm who may sell the app's ad space.
export const dynamic = 'force-static'

const ADMOB_PUBLISHER_ID = 'pub-7270136170155691'

export function GET() {
  return new NextResponse(`google.com, ${ADMOB_PUBLISHER_ID}, DIRECT, f08c47fec0942fa0
`, { headers: { 'Content-Type': 'text/plain' } })
}
