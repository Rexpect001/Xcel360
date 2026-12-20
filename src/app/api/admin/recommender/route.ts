export const dynamic = 'force-dynamic'
export const maxDuration = 120
import { NextRequest, NextResponse } from 'next/server'
import { getAuth } from '@/lib/auth'
import { parseEligibilityBatch } from '@/lib/recommender/eligibility'
import { buildItemSimilarity } from '@/lib/recommender/jobs'
import { activateVersion, trainRanker } from '@/lib/recommender/train'
import { tagListingsBatch } from '@/lib/recommender/tags'

/** Admin controls for the recommender: run a job now, or switch the live model version. */
export async function POST(req: NextRequest) {
  const session = await getAuth()
  if (!session || session.user.role !== 'ADMIN') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as { action?: string; version?: number }
  try {
    switch (body.action) {
      case 'train':
        return NextResponse.json(await trainRanker())
      case 'eligibility':
        return NextResponse.json(await parseEligibilityBatch({ limit: 25, budgetMs: 90_000 }))
      case 'tags':
        return NextResponse.json(await tagListingsBatch({ limit: 40, budgetMs: 90_000 }))
      case 'similarity':
        return NextResponse.json(await buildItemSimilarity())
      case 'activate':
        if (typeof body.version !== 'number' || body.version < 0) return NextResponse.json({ error: 'Pick a version' }, { status: 400 })
        await activateVersion(body.version)
        return NextResponse.json({ ok: true, active: body.version })
      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }
  } catch (e) {
    console.error('[admin/recommender]', e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed' }, { status: 500 })
  }
}
