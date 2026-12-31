import { NextResponse } from 'next/server'
import { readPublicSettings } from '@/lib/public-settings'
import { memo, PUBLIC_SETTINGS_CACHE_KEY } from '@/lib/memo'

// This endpoint reads runtime database settings. Building the container must
// not require production database credentials or bake those settings in.
export const dynamic = 'force-dynamic'

export async function GET() {
  // Every public page view calls this endpoint, so the database is read at
  // most once per 30 seconds per server, and concurrent misses share one query.
  const settings = await memo(PUBLIC_SETTINGS_CACHE_KEY, 30_000, readPublicSettings)

  return NextResponse.json(settings, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300' } })
}
