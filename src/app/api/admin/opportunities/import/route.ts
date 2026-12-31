export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { parseDeadline } from '@/lib/utils'
import { revalidateOpportunityPages } from '@/lib/revalidate-opportunities'
import { FieldError, listingFields } from '@/lib/security/admin-fields'

/** The same title at two organisations is two listings. */
const keyOf = (r: { title?: string; hostOrg?: string; deadline?: Date | null }) =>
  [r.title, r.hostOrg].map((s) => s?.toLowerCase().trim() ?? '').concat(r.deadline?.toISOString().slice(0, 10) ?? '').join('|')

export async function POST(req: NextRequest) {
  try {
    await requireAdmin('/opportunities')
    const rawRows: any[] = await req.json()

    if (!Array.isArray(rawRows) || rawRows.length === 0) {
      return NextResponse.json({ error: 'No rows provided' }, { status: 400 })
    }

    // Normalise deadlines up front so year-less dates never land as 2001
    let failed = 0
    const errors: string[] = []
    const rows: ReturnType<typeof listingFields>[] = []
    for (const r of rawRows) {
      try {
        rows.push(listingFields({ ...r, deadline: parseDeadline(r?.deadline) }))
      } catch (e) {
        failed++
        errors.push(e instanceof FieldError ? e.message : 'Invalid row')
      }
    }

    // ── Dedup within incoming batch by title+host+deadline ──
    const seenInBatch = new Set<string>()
    const uniqueRows = rows.filter((r: any) => {
      const key = keyOf(r)
      if (!r.title?.trim() || seenInBatch.has(key)) return false
      seenInBatch.add(key)
      return true
    })

    // ── Dedup against DB: fetch existing title+host+deadline combos ──
    const db = prisma as any
    const existing = await db.opportunity.findMany({
      where: { title: { in: uniqueRows.map((r: any) => r.title).filter(Boolean) } },
      select: { title: true, hostOrg: true, deadline: true },
    })
    const existingKeys = new Set(existing.map(keyOf))

    const deduped = uniqueRows.filter((r) => !existingKeys.has(keyOf(r)))
    const duplicates = rows.length - deduped.length

    if (deduped.length === 0) {
      return NextResponse.json({ created: 0, failed, duplicates, errors: errors.slice(0, 10) })
    }

    let created = 0

    const BATCH = 50
    for (let i = 0; i < deduped.length; i += BATCH) {
      const batch = deduped.slice(i, i + BATCH)
      try {
        const result = await db.opportunity.createMany({ data: batch, skipDuplicates: true })
        created += result.count
      } catch {
        for (const row of batch) {
          try {
            await db.opportunity.create({ data: row })
            created++
          } catch (rowErr: any) {
            failed++
            errors.push(rowErr?.message ?? 'Unknown error')
          }
        }
      }
    }

    if (created > 0) revalidateOpportunityPages()
    return NextResponse.json({ created, failed, duplicates, errors: errors.slice(0, 10) })
  } catch (err) {
    console.error('[import]', err)
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
}
